# CompanyOS Durable Task Engine — Phase 1 Design Specification

**Status:** Design only; not implemented  
**Target branch:** `db/staging-baseline-review`  
**Baseline commit reviewed:** `b4772cb6e2a9e3dac0838df3591ec8736af378d2`  
**Decision:** PostgreSQL is the durable task queue; a separate background worker service claims and executes tasks.

## 1. Purpose and non-goals

CompanyOS needs a tenant-safe, durable execution layer so the CEO orchestrator can delegate work, workers can execute independently, and the system can recover from crashes without falsely reporting success or repeating external side effects.

This phase defines the data model, invariants, migration requirements, and acceptance tests. It does not implement the models, create a migration, modify Supabase, provision Railway, or deploy a worker.

Non-goals for the first release:
- A general-purpose visual workflow builder.
- Arbitrary DAG/dependency scheduling.
- Agent-to-agent free-form autonomous messaging as a substitute for task assignment.
- Exactly-once guarantees for external providers.
- Finance/payment execution in the first pilot.

## 2. Architecture decision

Use the existing PostgreSQL database as the source of truth and queue. Run the worker as a separate long-lived service (recommended deployment target: Railway) using the same application codebase and a dedicated worker entry point.

The API creates tasks transactionally. The worker polls eligible tasks, claims them with a short database transaction, executes outside the transaction, and records outcomes. Polling is intentional for the first version: it avoids introducing Redis or another queue dependency before throughput requires one.

The worker must use a dedicated least-privilege database identity where practical. If the current Prisma deployment requires the same database role, compensate with strict service boundaries, no public client access to worker tables, and explicit organization/capability checks in every execution path. Never expose service credentials to the browser.

Suggested initial operating parameters (tune from measured load):
- Poll interval: 1–2 seconds when idle, with bounded backoff after database errors.
- Claim batch: 1 task per worker initially.
- Lease: 60 seconds; heartbeat every 15–20 seconds.
- Max attempts: 3 by default, overridable only by a validated task policy.
- Per-task execution timeout: explicit and task-type-specific.
- Graceful shutdown: stop claiming, finish or safely release current work, then exit.

## 3. Data model

Add two enums:

### TaskStatus
`DRAFT`, `QUEUED`, `ASSIGNED`, `RUNNING`, `AWAITING_APPROVAL`, `BLOCKED`, `UNCERTAIN`, `COMPLETED`, `FAILED`, `CANCELLED`.

### TaskAttemptStatus
`CLAIMED`, `RUNNING`, `AWAITING_APPROVAL`, `SUCCEEDED`, `FAILED`, `UNCERTAIN`, `ABANDONED`.

### CompanyTask

One durable business unit of work.

Required fields:
- `id UUID PK`
- `organizationId UUID NOT NULL`
- `title String NOT NULL`
- `taskType String NOT NULL` (stable allowlisted operation identifier, not a free-form tool name)
- `status TaskStatus NOT NULL DEFAULT DRAFT`
- `priority Int NOT NULL DEFAULT 3` (document and validate a bounded range, e.g. 1–5)
- `input Json NOT NULL` (validated against task-type schema; secrets and raw credentials prohibited)
- `result Json NULL` (structured, redacted result)
- `requestedByUserId UUID NULL`
- `assignedAgentId UUID NULL`
- `assignedMembershipId UUID NULL` (prefer membership, not bare user ID, to bind human assignment to a tenant)
- `blockedReason String? @db.Text`
- `failureReason String? @db.Text`
- `attemptCount Int NOT NULL DEFAULT 0`
- `maxAttempts Int NOT NULL DEFAULT 3`
- `availableAt DateTime NOT NULL DEFAULT now()`
- `dueAt DateTime NULL`
- `idempotencyKey String NOT NULL` (caller-provided or server-generated stable key)
- `createdAt`, `updatedAt`, `startedAt DateTime?`, `completedAt DateTime?`

Constraints and indexes:
- Unique `[organizationId, idempotencyKey]`.
- Unique `[id, organizationId]` to support composite tenant-scoped foreign keys.
- Queue index `[status, availableAt, priority, createdAt]`; validate actual query plan before adding partial indexes.
- Tenant listing index `[organizationId, status, createdAt]`.
- Attempt policy check: `maxAttempts > 0`, `attemptCount >= 0`; enforce at service boundary and preferably SQL CHECK constraints in migration.
- Terminal states cannot be reopened through generic update APIs.

### TaskExecutionAttempt

One row per claimed execution attempt.

Fields:
- `id UUID PK`
- `organizationId UUID NOT NULL`
- `taskId UUID NOT NULL`
- `attemptNumber Int NOT NULL`
- `status TaskAttemptStatus NOT NULL DEFAULT CLAIMED`
- `workerId String NOT NULL` (opaque worker instance identifier; no secrets)
- `leaseExpiresAt DateTime NOT NULL`
- `heartbeatAt DateTime NOT NULL`
- `startedAt DateTime NOT NULL`
- `finishedAt DateTime?`
- `externalOperationRef String?` (provider operation ID/reference, never access tokens)
- `idempotencyKey String NOT NULL`
- `errorCode String?`, `errorMessage String? @db.Text`
- `createdAt DateTime NOT NULL DEFAULT now()`

Constraints/indexes:
- Composite FK `[taskId, organizationId]` → `CompanyTask[id, organizationId]`.
- Unique `[taskId, attemptNumber]`.
- Unique `[id, organizationId]` for tenant-safe references.
- Index `[status, leaseExpiresAt]` for recovery scans.
- Index `[organizationId, taskId, createdAt]`.
- A claim transaction must enforce one active attempt per task. Use a conditional update/row lock; do not rely on a non-atomic read-then-write check.

### TaskEvent

Append-only task history.

Fields:
- `id UUID PK`, `organizationId UUID NOT NULL`, `taskId UUID NOT NULL`
- `attemptId UUID?`
- `eventType String NOT NULL` (allowlisted event names)
- `fromStatus TaskStatus?`, `toStatus TaskStatus?`
- `actorType String NOT NULL` (USER, CEO_ORCHESTRATOR, WORKER, SYSTEM)
- `actorId String?`
- `metadata Json?` (redacted; no secrets or unrestricted provider payloads)
- `createdAt DateTime NOT NULL DEFAULT now()`

Use composite tenant FK to CompanyTask. Events are insert-only for application roles; corrections are new events, not edits. Index `[organizationId, taskId, createdAt]` and `[attemptId]`.

### TaskEvidence

Proof supporting task outcomes.

Fields:
- `id UUID PK`, `organizationId UUID NOT NULL`, `taskId UUID NOT NULL`, `attemptId UUID?`
- `evidenceType String NOT NULL`
- `description String NOT NULL @db.Text`
- `sourceRef String?` (provider object ID or internal record ID; never a bearer URL containing secrets)
- `metadata Json?` (allowlisted and redacted)
- `createdAt DateTime NOT NULL DEFAULT now()`

Use composite tenant FK to CompanyTask. Index `[organizationId, taskId, createdAt]`. Evidence is append-only. A task type defines what evidence is sufficient; generic text alone is not sufficient proof for external side effects.

### ApprovalRequest extension

Add nullable `taskId` and `executionAttemptId` links for backward compatibility with existing approval flows. Add tenant-safe relations/indexes. Approval validation must additionally verify that the request, task, attempt, organization, agent, tool/action name, and canonical action payload digest all match. After approval, resume the same attempt under a fresh worker lease. If that attempt becomes uncertain or fails and a new attempt is required, obtain a new approval; approval of one attempt must not authorize a later retry.

Before implementing the Prisma relation, confirm relation naming and composite unique constraints against the complete schema. Where Prisma cannot express the desired three-way consistency cleanly, enforce it with a database constraint/trigger plus transaction-level validation; do not silently weaken tenant integrity.

## 4. Tenant integrity and authorization

Tenant isolation is a hard invariant, not just a query convention.

1. Every task-owned table stores `organizationId`.
2. Composite foreign keys bind child rows to the same organization as their parent task.
3. Agent assignment must bind `assignedAgentId + organizationId` to an Agent in that same organization (add `@@unique([id, organizationId])` to Agent).
4. Human assignment should bind `assignedMembershipId + organizationId` to an active Membership in that organization (add `@@unique([id, organizationId])` to Membership; active status is checked transactionally).
5. Requesting user and approving user must be authenticated and active members at the time of the operation. A plain User FK does not establish organization membership.
6. Check role/capability at task creation, assignment, approval, claim, and immediately before every external side effect. Do not trust the role captured when a task was queued.
7. Worker credentials are server-side only. Browser clients must not write task, attempt, event, or evidence rows directly.
8. Do not rely on RLS alone: Prisma/service-role execution may bypass RLS. Every server query must include organization scope and authorization.
9. Do not store OAuth tokens, passwords, API keys, raw session tokens, or unnecessary personal data in task input, output, events, or evidence.

## 5. State transition rules

- DRAFT → QUEUED or CANCELLED.
- QUEUED → ASSIGNED or CANCELLED.
- ASSIGNED → RUNNING, QUEUED (unassign), or CANCELLED.
- RUNNING → AWAITING_APPROVAL, BLOCKED, UNCERTAIN, COMPLETED, FAILED, or CANCELLED.
- AWAITING_APPROVAL → RUNNING (after approval, the same attempt is resumed with a fresh worker lease), BLOCKED, or CANCELLED. Approval itself does not execute the action. The approval remains bound to that exact attempt and canonical action digest; it cannot authorize a new attempt.
- BLOCKED → QUEUED or CANCELLED after the blocker is resolved.
- UNCERTAIN → COMPLETED only after reconciliation proves success; FAILED only after reconciliation proves failure/no effect; otherwise remain UNCERTAIN for human review.
- FAILED → QUEUED only through an explicit retry operation when retryable and below max attempts.
- COMPLETED and CANCELLED are terminal.

Every transition must be a conditional/compare-and-set update that checks the expected current status. Write the state change and TaskEvent in the same database transaction. Do not expose a generic endpoint that accepts arbitrary status values.

A lease expiry is not proof that the external action failed. Expired RUNNING attempts move to recovery assessment; if an external effect may have happened, mark UNCERTAIN and reconcile before retry.

## 6. Claiming, execution and recovery

Claim protocol:
1. Worker polls eligible QUEUED tasks whose `availableAt <= now()`.
2. In a short transaction, lock/claim one task using PostgreSQL row locking (e.g. `FOR UPDATE SKIP LOCKED`) or a conditional update.
3. Verify organization, task type allowlist, agent status, current authorization policy, retry budget and task payload schema.
4. For a new task, create TaskExecutionAttempt, increment attempt count, set task RUNNING and lease/heartbeat values, and append TaskEvent atomically. For an approved AWAITING_APPROVAL task, resume its existing attempt only after verifying the exact approval and action digest, then issue a fresh lease; do not create a new attempt for the approved action.
5. Commit before doing network or model work.
6. Execute with bounded timeout and provider idempotency key where supported.
7. Heartbeat during long work. If lease ownership is lost, stop before starting any new side effect.
8. Record outcome, evidence and state/event changes transactionally.

Recovery:
- A separate recovery loop scans expired leases.
- If no external side effect was started, mark attempt ABANDONED and safely requeue if policy permits.
- If side-effect status is unknown, mark attempt/task UNCERTAIN; never blindly retry.
- Reconcile using provider operation references, provider idempotency lookup, or a human check.
- Persist reconciliation result and evidence before transitioning.
- Bound recovery concurrency and log every recovery decision.

The first version can poll PostgreSQL directly; a transactional outbox is not required for queue correctness if the task row itself is the durable queue. Add an outbox only when reliable event fan-out or external queue publishing is introduced.

## 7. Separate worker service boundary

Suggested code boundary (paths are proposals, not existing files):
- `src/lib/tasks/contracts.ts`: task types, input schemas, transition contracts.
- `src/lib/tasks/service.ts`: create, assign, approve, transition, cancel.
- `src/lib/tasks/claim.ts`: atomic claim transaction.
- `src/lib/tasks/recovery.ts`: lease expiry and reconciliation.
- `src/lib/tasks/evidence.ts`: evidence validation and persistence.
- `src/workers/company-task-worker.ts`: worker process entry point.
- `src/lib/tasks/handlers/<task-type>.ts`: allowlisted task handlers.

The worker should not call the public chat route to execute tasks. It should call typed task handlers and existing domain services directly, with shared capability/authorization checks. LLM planning and tool selection may propose a task; deterministic handlers own execution and validation.

Deploy the worker as a separate Railway service from the web app, with independent health checks, restart policy, resource limits, logs and secrets. Do not provision or deploy it as part of this design phase.

## 8. First pilot: customer follow-up

Pilot task type: `sales.customer_follow_up`.

Initial safe scope:
- Read a real lead/contact and recent communication history.
- Draft a personalized follow-up message.
- Save draft and attach evidence to the task.
- Require human approval before sending.
- On approval, revalidate contact, channel, consent/opt-out status, connected account ownership and message content.
- Send once using provider idempotency if available; otherwise use an explicit reconciliation strategy.
- Record provider message ID and delivery result as evidence.
- Report to CEO only what the provider or database confirms.

No autonomous payment, refund, or financial ledger mutation in the first pilot.

## 9. Migration plan and staging safety

1. Reconfirm current branch HEAD and schema drift before editing.
2. Add enums/models and relation fields in Prisma schema only on the isolated feature branch.
3. Generate a migration from the Prisma schema against a disposable local PostgreSQL database, not production.
4. Review generated SQL manually for destructive operations, FK ordering, indexes, defaults, and CHECK constraints.
5. Add tests before applying to staging.
6. Back up/export staging metadata and confirm exact project reference before any staging migration.
7. Apply only to the empty CompanyOS staging project after explicit approval; never apply to production in this phase.
8. Run Prisma migration status, schema introspection, tenant-isolation tests and worker integration tests.
9. Keep the migration reversible where possible; document forward-fix steps for irreversible data changes.
10. No broad grants to anon/authenticated. Keep worker tables server-only; review grants and RLS policies separately.

## 10. Required acceptance tests

### Schema and tenant isolation
- Child attempt/event/evidence cannot reference a task from another organization.
- Agent assignment cannot cross organizations.
- Membership assignment cannot cross organizations or use an inactive membership.
- Duplicate idempotency key in one organization is rejected; same key in another organization is allowed.
- Unauthorized users cannot list, create, assign, cancel, or inspect another organization's tasks.
- Browser/public Supabase roles cannot insert/update worker execution tables.

### Concurrency and lifecycle
- Two workers racing for one task produce exactly one active claim.
- Repeated API request with same idempotency key creates one task.
- Invalid state transitions are rejected.
- Terminal tasks cannot be reopened.
- Event and state update either both commit or both roll back.
- Attempt count and max-attempt policy are enforced under concurrent claims.
- Approval for one task/attempt/payload cannot authorize another.

### Crash and side-effect safety
- Worker crash before side effect can be recovered and retried safely.
- Worker crash after provider success but before DB success produces UNCERTAIN, not blind retry.
- Provider idempotency prevents duplicate side effects where supported.
- Expired lease does not permit the old worker to continue new side effects.
- Reconciliation can resolve success, failure/no-effect, or remain uncertain.
- Evidence is required for COMPLETED and matches the task/attempt.
- Secrets are redacted from events, errors, evidence and logs.

### Worker operations
- Worker shuts down gracefully.
- Database outage triggers bounded backoff, not a tight retry loop.
- Invalid task payload is quarantined/failed with a reason and does not crash the worker fleet.
- Unsupported task type fails closed.
- Worker health endpoint reports liveness and database connectivity separately.
- Metrics include queue depth, oldest queued age, claim latency, execution duration, retry count, uncertain count and failure rate.

## 11. Exit criteria for Phase 1

Phase 1 is complete only when:
- Schema design is reviewed against the full Prisma schema.
- Composite tenant constraints are proven by tests.
- Migration SQL is reviewed and passes on disposable PostgreSQL.
- State transition and concurrency tests pass.
- Worker execution/recovery contracts are agreed.
- No production schema or data has changed.

**Explicit approval still required before:** implementing schema changes, creating/applying a Supabase migration, provisioning Railway resources, setting secrets, deploying the worker, opening a PR, or merging.
