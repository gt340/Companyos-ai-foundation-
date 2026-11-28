# CompanyOS — Current Product Status Audit

Audit branch: `security/ceo-action-hardening`
Audit date: 2026-11-28
Scope: source-code and schema inspection only. No production deployment, merge, Supabase migration, or live external action was performed.

## Executive assessment

CompanyOS has a substantial AI-assisted business application foundation, including a CEO chat interface, CRM and sales tools, marketing tools, Google integrations, persistent agent memory, executive reports, and an approval flow for mutations.

It is not yet a fully operational AI-powered company operating system or a true multi-agent orchestration platform. The current product is more accurately described as a single CEO assistant with CRM/marketing capabilities and several agent identity records. The existence of agent records does not mean those agents independently receive work, execute it, and report results.

## Verified capabilities

- Organization-scoped users, memberships, and Owner/Admin/Member/Viewer roles.
- Assistant tool registry and centralized role authorization.
- Signed action-approval tokens bound to user, organization, tool, and arguments, with a database-backed one-time approval claim.
- CEO memory and executive report tools.
- CRM and sales operations, including leads, deals, sales-specific tasks, follow-ups, and communication logs.
- Marketing profile, campaign, content, competitor, and marketing analysis tools.
- Personal Google integrations for Gmail and Calendar, plus other registered integrations.
- Finance-related Prisma models exist, including accounts, transactions, invoices, payments, budgets, suppliers, categories, and approval thresholds.

## Confirmed functional gaps

### 1. No company-wide task engine

The schema has `SalesTask`, which is scoped to sales work. It does not contain a general task model with department, assigned agent/user, due date, dependencies, execution attempts, result evidence, and status history.

There is no general `Task`, `Workflow`, or `WorkflowRun` model in the inspected Prisma schema. Consequently, the CEO cannot yet reliably create, delegate, track, retry, and close arbitrary work across departments using a common task lifecycle.

### 2. Agent records are not autonomous workers

The schema contains CEO, Sales, Marketing, and Finance agent identities. However:
- The CEO is the operational assistant in the chat route.
- Sales and Marketing capabilities are tools executed within the CEO assistant flow; they are not independent agent runtimes.
- The Finance agent currently has identity/prompt foundation only and no finance operations in the assistant tool registry.
- `send_agent_message` writes a business-event memory record for another agent. It does not wake an agent, enqueue a task, run an agent, or produce a verified completion result.

Do not describe these records or memory messages as real delegation.

### 3. Finance is not operational

Finance data models and prompt templates exist, but the assistant has no complete finance toolset for listing/creating/reconciling transactions, invoices, payments, budgets, or financial reports. No financial dashboard should claim live financial intelligence until real records and integrations are connected.

### 4. Dashboard data gaps

Some executive dashboard sections are placeholders or explicitly disconnected from their underlying data. KPI, sales, and financial panels must be connected to actual organization-scoped records before they can be treated as operational reporting.

### 5. Documentation is stale

The README still describes AI agents as out of scope. The progress report describes the old foundation phase as complete and AI agents as unbuilt. Those descriptions no longer reflect the current source tree.

## Security and reliability work completed on this branch

- Centralized assistant-tool role authorization replaced the earlier incomplete role map.
- Unknown and malformed roles fail closed.
- Members are limited to the approved CRM, sales, campaign-preparation, and internal operational allowlist.
- Viewers can update their own profile, but not company records.
- Ownership transfer is restricted to the Owner, not Admin.
- Paid image generation and editing are classified as mutating actions and require confirmation.
- Persistent agent-memory writes are classified as mutations.
- The chat route now rejects unauthorized mutations before creating an approval request.
- Parallel tool calls are disabled while the approval protocol supports one mutation proposal per turn. This prevents extra calls in a mixed batch from being silently discarded.
- Execution still rechecks authorization at the tool-execution boundary.
- CI run for commit `70ed3e7a868ee1d4a4c3e57d70961b9c01bc16c9` passed unit tests and TypeScript type-check. Later commits must be validated independently.

## Database migration constraint

The connected Supabase project currently reports 22 entries in `supabase_migrations.schema_migrations`. The repository contains only one committed Prisma migration directory (`20260811000000_init`). A read-only catalog query did not find a Prisma `_prisma_migrations` table in the inspected `public` or `supabase_migrations` schemas. This indicates that the live database has been managed through Supabase migration history while the repository carries a single Prisma baseline; the two histories are not currently a reproducible, aligned migration chain.

Do not add task/workflow tables or alter the live schema until the authoritative schema source and migration history are reconciled. Do not run `prisma migrate deploy`, `prisma db push`, or Supabase migrations as part of this audit.

## Recommended implementation order

1. Reconcile Prisma and Supabase migration histories and establish one reproducible schema-change process.
2. Design and implement the generic company task model and task lifecycle: queued, assigned, running, awaiting approval, blocked, completed, failed, and cancelled.
3. Add a workflow/run layer with dependencies, retries, idempotency, execution logs, and evidence-bearing results.
4. Turn the CEO into the orchestrator: classify requests, create tasks, assign department/agent/user, trigger supported execution, monitor results, and report verified outcomes.
5. Implement specialized agent runtimes only when they can independently consume assigned work, use scoped tools, and return structured results. Start with the CEO runtime; do not simulate delegation with messages.
6. Add finance tools with organization scoping, role checks, approval thresholds, immutable audit history, and no automatic money movement.
7. Connect executive dashboards to actual records and clearly label any remaining data gaps.
8. Update user-facing documentation and add end-to-end tests for task orchestration, approvals, failure handling, and tenant isolation.

## Release status

This branch is an isolated engineering workstream. No pull request, merge, production deployment, live external action, or database migration has been performed. Passing CI does not by itself constitute production readiness or a security sign-off.
