# CompanyOS — Company Task and Workflow Engine Design

Status: Proposed architecture; not implemented.
Branch: `security/ceo-action-hardening`
Scope: Design only. No Prisma schema, Supabase schema, production data, or deployed service was changed.

## 1. Product objective

Provide one reliable execution system through which the Founder can instruct the CEO Agent to plan work, create company tasks, route work to a department or responsible agent/person, request approvals where required, execute supported operations, track outcomes, and report evidence.

The system must distinguish:
- Department: organizational ownership (Sales, Marketing, Finance, Operations).
- Agent: an AI worker with a defined role, prompt, scoped tools, and execution runtime.
- Task: a unit of work with a measurable objective and lifecycle.
- Workflow: a reusable sequence/graph of tasks and dependencies.
- Tool: a capability invoked by a worker under authorization and approval controls.
- Event: an immutable record of a lifecycle transition or execution result.

A department or agent record alone is not proof that work is being performed.

## 2. Recommended execution model

Start with one operational CEO orchestrator. Departments are organizational routing destinations. Specialized agents become executable only after each has a worker runtime, scoped tool permissions, input/output contracts, retry policy, and end-to-end tests.

Proposed flow:

1. Founder submits an instruction.
2. CEO reads organization context and classifies the desired outcome.
3. CEO creates a plan containing one or more tasks with clear acceptance criteria.
4. Each task is assigned to a department and, where supported, a user or executable agent.
5. Policy validates tenant scope, role, tool permissions, budget limits, and approval requirements.
6. Tasks with sensitive or external side effects enter `AWAITING_APPROVAL`; other permitted tasks enter `QUEUED`.
7. A worker claims an eligible task using a lease and idempotency key.
8. Worker executes only registered tools and stores structured results, evidence references, and errors.
9. The task is marked `COMPLETED` only when acceptance criteria are met and a result is persisted. Otherwise it is `FAILED`, `BLOCKED`, or returned for retry.
10. CEO summarizes verified results, pending work, blockers, and evidence for the Founder.

## 3. Task lifecycle

Recommended states:

- `DRAFT`: planned but not submitted.
- `QUEUED`: ready for assignment/execution.
- `ASSIGNED`: assigned to a worker or responsible person.
- `RUNNING`: actively held by a worker lease.
- `AWAITING_APPROVAL`: blocked pending explicit approval.
- `BLOCKED`: waiting on a dependency, missing input, integration, or human decision.
- `COMPLETED`: acceptance criteria satisfied with persisted result/evidence.
- `FAILED`: terminal failure or exhausted retry policy.
- `CANCELLED`: explicitly cancelled.

All transitions must be validated server-side. A UI must not be able to mark arbitrary work completed without an execution result or an explicitly recorded human completion event. Reopening a completed task should create a new attempt or revision rather than erase its history.

## 4. Proposed data model (design only)

### Task
- id (UUID)
- organizationId (tenant boundary; required on every query)
- title, description, objective
- departmentKey
- status
- priority
- createdByUserId / createdByAgentId
- assignedToUserId / assignedToAgentId
- dueAt, startedAt, completedAt
- input JSON (validated against task type schema)
- result JSON (validated output)
- acceptanceCriteria JSON
- idempotencyKey
- attemptCount, maxAttempts, nextAttemptAt
- blockedReason, failureCode, failureMessage
- createdAt, updatedAt

### TaskAttempt
One row per execution attempt:
- taskId, organizationId, attemptNumber
- worker identity and lease token
- startedAt, finishedAt, outcome
- tool call references, structured output, error details
- token/cost/usage measurements where available

### TaskEvent
Append-only lifecycle history:
- taskId, organizationId
- eventType, previousStatus, nextStatus
- actor type/id
- payload JSON
- createdAt

### Workflow
Reusable definition:
- organizationId, name, description, version, status
- definition JSON with validated steps, dependencies and task templates
- createdBy, createdAt, updatedAt

### WorkflowRun
One execution instance:
- organizationId, workflowId, version
- status, input, result
- startedAt, finishedAt, createdBy
- idempotencyKey

### WorkflowStepRun
- workflowRunId, stepKey, taskId
- status, dependency state, output mapping
- startedAt, finishedAt

These are conceptual entities, not migration-ready SQL. Final names, relations, indexes, enums and foreign keys must be validated against the reconciled Prisma/Supabase schema before implementation.

## 5. Worker and queue requirements

The worker must:
- Claim tasks atomically so two workers cannot execute the same attempt.
- Use a lease with expiry and heartbeat; recover abandoned RUNNING tasks safely.
- Enforce idempotency for retried tool calls and external requests.
- Apply bounded retries with exponential backoff and explicit terminal failure.
- Respect task deadlines, cancellation, rate limits and per-organization budgets.
- Never hold a database transaction open while calling a slow external API.
- Persist attempt start, tool activity, result, failure and completion events.
- Redact secrets and sensitive integration payloads from logs.
- Avoid treating a queued task or sent agent message as completed work.

A durable queue/worker is preferable to relying on a chat request or serverless request remaining alive. The queue should be an execution transport; the database task record remains the source of truth.

## 6. Approval and authorization

- Reuse the signed, argument-bound, one-time approval protocol where suitable; do not create a weaker parallel approval mechanism.
- Approval must be bound to organization, requesting user, task, tool, exact arguments, expiry, and one-time execution claim.
- Re-check role and tool policy at execution time, not only when proposing the task.
- External communication, publishing, financial actions, destructive actions, and paid AI generation require explicit approval according to policy.
- Finance write operations must also respect organization approval thresholds. No autonomous transfer, payout, refund, or payment initiation should be introduced in the first finance release.
- A task awaiting approval must remain visibly pending; it must not be reported as completed.

## 7. Department and agent boundaries

Initial routing:
- Sales: leads, contacts, deals, sales follow-ups and sales-specific work.
- Marketing: campaign planning, content drafting, competitor research and metrics.
- Finance: read-only financial reporting first; controlled record creation after reconciliation and authorization review.
- Operations: general internal tasks and coordination; avoid claiming external operational integrations until implemented.
- CEO: intake, planning, routing, monitoring, escalation and evidence-based reporting.

A specialized agent is ready for activation only when it can:
1. Consume an assigned task from the durable queue.
2. Validate its input contract.
3. Use only its allowed tools and tenant context.
4. Request approval when required.
5. Return a typed result with evidence references.
6. Report blocked/failed states honestly.
7. Be tested independently and end-to-end.

The existing `send_agent_message` memory behavior must not be represented as task delegation.

## 8. API and UI surfaces

Proposed server-side operations:
- Create task / create plan.
- List and filter tasks by organization, department, status, assignee and due date.
- Assign/reassign task.
- Approve/reject task action.
- Cancel task.
- Retry eligible failed task.
- Read task timeline, attempts and evidence.
- Create/update workflow definitions.
- Start/cancel workflow runs.
- Read workflow run status and step results.

The UI should show:
- Company-wide task inbox and department views.
- Clear status, owner, due date, priority and blockers.
- Approval queue distinct from normal tasks.
- Task timeline with attempts and tool evidence.
- Workflow run progress and failed steps.
- CEO report with completed, in-progress, awaiting-approval, blocked and failed counts.

## 9. Security, tenant isolation and observability

- Every task, attempt, event, workflow and run is organization-scoped.
- Derive organization membership and role from authenticated server context; never trust organizationId or role supplied by the browser.
- Add tenant-isolation tests for every read/write path.
- Use least-privilege worker credentials and per-agent tool allowlists.
- Keep event history append-only to the extent supported by the database role model.
- Record actor, task, tool, approval reference, timestamps, result status and correlation IDs.
- Add metrics for queue age, execution duration, retry rate, approval wait time, failure rate and cost by organization.
- Do not log access tokens, API keys, OAuth refresh tokens, or full sensitive customer data.

## 10. Implementation gates

Do not implement the schema or worker until these gates are complete:

1. Export and preserve the current Supabase schema, indexes, constraints, policies, functions, triggers and extensions as a read-only baseline.
2. Obtain the SQL contents of all 22 recorded Supabase migrations and map each to its resulting schema changes. GitHub history inspection found no committed `supabase/migrations` files; the repository contains only one Prisma baseline migration. Migration SQL must be recovered from a trusted external source or recreated only through a reviewed schema-diff/baselining process against a disposable database; do not infer SQL from migration names.
3. Compare the baseline and every migration against current `prisma/schema.prisma`. The live database currently has 56 public tables while the active branch maps 47; explicitly reconcile the nine tables not modeled on this branch (`cloned_voices`, `knowledge_chunks`, `knowledge_documents`, `ownership_transfers`, `passkeys`, `user_security`, `user_sessions`, `voice_usage_logs`, `webauthn_challenges`). The two voice tables have models and an ElevenLabs implementation on the separate `voice-tools` branch, but that branch is 16 commits behind `main` and is not integrated; do not treat it as production-ready or merge it without rebase, security fixes, role-policy integration, and tests.
4. Determine whether the original Prisma migration is a historical baseline or a migration intended to be replayed. Its header says it mirrors a live schema and should be marked applied with `prisma migrate resolve`; do not execute it blindly.
5. Decide and document the authoritative schema workflow: Prisma Migrate or Supabase CLI migrations. Avoid maintaining two independent histories.
6. Audit grants, RLS policies, functions and service-role access for every table. RLS and SQL grants are separate controls; in particular, review the broad `anon`/`authenticated` table grants (including `TRUNCATE`) found on the nine unmodeled tables. Reconcile migration metadata without altering live objects; prepare a reviewed recovery/baselining plan and test it against a disposable staging database.
7. Only then add task/workflow schema, migration tests and worker implementation.

No `db push`, `prisma migrate deploy`, `prisma migrate resolve`, Supabase DDL, or production schema change is authorized by this design document.

## 11. Delivery sequence and acceptance criteria

### Phase A — Schema governance
- Reproducible clean database build.
- Schema diff has no unexplained drift.
- Migration history can be replayed on a disposable database.
- Production schema remains unchanged during validation.

### Phase B — Task foundation
- Task CRUD and state machine.
- Tenant/role authorization.
- Append-only events and attempt history.
- Atomic claim, lease, idempotency and retry tests.

### Phase C — CEO orchestration
- Convert natural-language instructions into structured plans.
- Ask for missing critical inputs rather than inventing details.
- Create tasks and route only to supported capabilities.
- Monitor task results and report evidence with accurate statuses.

### Phase D — First specialized worker
- Start with one department workflow whose tools already exist, likely Sales or Marketing.
- Demonstrate queue consumption, scoped execution, approval, retries, and structured results end-to-end.
- Do not activate all agent records at once.

### Phase E — Finance and operations
- Start Finance with read-only reconciliation/reporting.
- Add controlled writes only after thresholds, approval and audit trails are tested.
- Add further department workflows only when backed by real tools and operational data.

Release gate: no feature is called complete until its happy path, authorization failures, approval path, retry/failure path, tenant isolation and evidence reporting are covered by automated tests.
