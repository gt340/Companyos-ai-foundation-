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

### 5. Documentation was stale; branch updates now correct it

The README and progress report were updated on this branch to describe the current product maturity and explicitly warn against unreviewed database migrations. The task/workflow design is documented separately. These documentation changes are not yet a production release.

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

The connected Supabase project currently reports 22 entries in `supabase_migrations.schema_migrations`. The repository contains only one committed Prisma migration directory (`20260811000000_init`). A read-only catalog query did not find a Prisma `_prisma_migrations` table in the inspected `public` or `supabase_migrations` schemas. This indicates that the live database has been managed through Supabase migration history while the repository carries a single Prisma baseline; the two histories are not currently a reproducible, aligned migration chain. The initial Prisma SQL itself says it mirrors the schema already applied directly to Supabase and instructs maintainers to mark it applied with `prisma migrate resolve`, not blindly replay it.

A GitHub history query found no commits for `supabase/migrations`; the only committed Prisma migration history is the single baseline directory. The 22 Supabase migration names remain in the live migration ledger, but their SQL bodies are not present in the repository history inspected. They cannot safely be reconstructed from names alone; recovery must use retained developer workspaces, deployment/CI artifacts, backups, or another authoritative source and be verified against the live schema.

Do not add task/workflow tables or alter the live schema until the authoritative schema source and migration history are reconciled. Do not run `prisma migrate deploy`, `prisma db push`, or Supabase migrations as part of this audit.

### Additional live-schema mismatch found on 2026-11-28

A read-only comparison of `information_schema.tables` with `@@map` entries in the current Prisma schema found:
- 56 base tables in the live `public` schema.
- 47 mapped Prisma models.
- 9 live tables with no corresponding Prisma model: `cloned_voices`, `knowledge_chunks`, `knowledge_documents`, `ownership_transfers`, `passkeys`, `user_security`, `user_sessions`, `voice_usage_logs`, and `webauthn_challenges`.
- No Prisma model mapped to a table that was absent from the live `public` schema in this comparison.

This is a schema representation gap, not proof that the tables are unused or insecure. Some may be accessed through raw SQL or dedicated service code. That must be verified before adding models or changing their structures. In particular, `user_security` stores two-factor secrets and backup codes, while `passkeys` stores credential public keys and counters; their access paths and authorization controls require explicit review.

The live tables were previously confirmed to have RLS enabled. RLS being enabled does not, by itself, establish that every application access path is safe; review policies, grants, service-role usage, and direct database access separately.

### Access-path and RLS review for the nine unmodeled tables

The source tree confirms that several of these tables are accessed through Supabase clients rather than Prisma:
- `knowledge_documents` and `knowledge_chunks` are accessed by knowledge-base routes and document processing. The processing/deletion paths use a service-role client, and the inspected upload/delete routes perform membership and knowledge-base role checks before privileged writes.
- `passkeys` and `webauthn_challenges` are accessed by passkey registration and authentication routes. Registration uses the signed-in user's Supabase client; authentication lookup/verification uses a service-role client.
- Passkey authentication currently reads a valid challenge, verifies the WebAuthn response, and only then deletes the challenge. The live `webauthn_challenges` table has a primary key on `id` and a non-unique index on `userId`, but no uniqueness constraint for `(userId, type)`. Concurrent verification requests may therefore race before challenge deletion/counter update. Treat passkey replay/concurrency resistance as an unresolved security item; design an atomic one-time challenge-claim mechanism and counter update only after the migration source of truth is reconciled. Do not patch this by consuming challenges before verification, because unauthenticated invalid requests could then burn a legitimate user's challenge.
- `ownership_transfers` is accessed through Supabase clients; the inspected initiation route verifies the current Owner, while acceptance checks the signed-in user's email against the transfer target.
- `user_security` is accessed through the signed-in user's Supabase client. The inspected backup-code endpoint stores SHA-256 hashes and returns plaintext codes once.
- `user_sessions` is written through a service-role client after passkey authentication.
- The unmerged `voice-tools` branch contains ElevenLabs stock/cloned voice listing, cloning, deletion, speech generation, and Google Drive upload. A read-only live-schema comparison confirms that the two table column sets and indexes match the Prisma models on that branch; both tables have RLS enabled and no policies, consistent with the branch's intended server-only Prisma access. However, the active branch's centralized role allowlists do not include the voice tool names, so simply copying the voice module into the active branch would make those mutating tools fail closed for every role until explicit role policy is added. If integrated, voice cloning/deletion and platform-credit-consuming speech generation should remain Owner/Admin-only and confirmation-gated. Its implementation has unresolved reliability/security defects: monthly usage is checked before TTS generation but recorded only afterward; logging failures are swallowed; concurrent requests can overspend the monthly character cap; concurrent clone requests can exceed the per-company clone cap; and the 10 MB recording limit relies on Drive metadata without enforcing the actual downloaded byte length. Written consent is represented by a requester-supplied boolean and note, not independently verified evidence. Do not merge or activate this branch until these controls are redesigned and tested against the reconciled schema.
- The two voice tables are represented by `ClonedVoice` and `VoiceUsageLog` models, plus a 577-line ElevenLabs voice-tool implementation, on the separate `voice-tools` branch. That branch is three commits ahead of `main` but 16 commits behind it, and is not merged into the active security branch. Its tree contains no separate voice migration SQL. The active branch therefore still has no Prisma models or registered voice tools, even though the live database contains the two tables. These are not proven orphaned tables; they are an unintegrated feature whose schema provenance and migration history remain unresolved. No matching Supabase Edge Functions, PostgreSQL triggers, or PostgreSQL functions were found in the live project.

Read-only policy inspection found RLS enabled on all nine tables. Seven have explicit policies: organization membership for the two knowledge tables; current-owner/target-user rules for ownership transfers; and user-self rules for passkeys, user security, sessions, and WebAuthn challenges. `cloned_voices` and `voice_usage_logs` have no policies, so ordinary roles are default-denied by RLS unless a privileged service path is used.

A fresh catalog-level privilege audit found that `anon` and `authenticated` have broad table privileges — including SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, and TRIGGER — across all 56 public tables, not only the nine tables without Prisma models. The same broad ACL pattern appears in the `public` schema's default privileges for objects created by both `postgres` and `supabase_admin`, so newly created tables may inherit the same grants unless defaults are changed. RLS does not protect TRUNCATE and does not itself remove SQL privileges. This is a material least-privilege concern. However, catalog privileges alone do not prove that a caller using the public Data API can issue TRUNCATE or establish a direct database session as `anon`/`authenticated`; those execution paths must be tested separately. Do not revoke grants or alter default privileges on Production as part of this audit.

A fresh policy inventory confirms 40 policies across 38 of the 56 public tables. Eighteen RLS-enabled tables have no policy and are therefore default-denied to ordinary roles through RLS: `activity_logs`, `cloned_voices`, `companies`, `company_documents`, `invitations`, `notifications`, `organization_settings`, `organizations`, `permissions`, `role_permissions`, `roles`, `team_members`, `teams`, `users`, `video_budgets`, `video_generation_jobs`, `voice_usage_logs`, and `zoom_connections`. These may be intentionally server-only, but every table's actual access path must be verified before adding policies.

The original Prisma baseline migration contains a comment claiming that enabling RLS locks tables out of the PostgREST/anon API surface. That statement is too broad: RLS governs row access, while SQL grants govern whether roles can reach tables. Keep the historical migration file unchanged; correct the documentation and address the grants only through a reviewed, forward migration after the full access model is understood.


### Fresh read-only Production and staging snapshot (2026-11-29)

The correct `gt340` Supabase account connection was restored and verified. Read-only project access, verbose table catalogue retrieval, migration listing, SQL catalog queries, and Supabase advisors all succeeded.

- Production project `sjdipwiazrsmexnffjba` is `ACTIVE_HEALTHY` in `eu-west-1`.
- Production contains 56 public base tables; all 56 have RLS enabled.
- The active branch's `prisma/schema.prisma` maps 47 tables. The nine live tables without models on this branch remain: `cloned_voices`, `knowledge_chunks`, `knowledge_documents`, `ownership_transfers`, `passkeys`, `user_security`, `user_sessions`, `voice_usage_logs`, and `webauthn_challenges`. A column-name comparison initially found two missing Prisma fields on modeled tables: `users.lastActiveOrganizationId` (with a live FK to `organizations.id`) and `organization_settings.sessionTimeoutMinutes` (integer, default 720). Both fields are now represented in Prisma, including the user-to-organization relation. The workspace settings PATCH route already accepts and persists `sessionTimeoutMinutes` through Prisma, so the omission was a real schema/client alignment defect. After the branch fix, all 47 modeled tables' scalar column names matched the live catalog in the comparison. Column types, defaults, indexes, constraints, and relation delete/update actions still require full equivalence review.
- Production records 22 Supabase migrations. The repository still contains only the single committed Prisma baseline migration; the SQL bodies of the 21 later Supabase migrations have not been recovered from inspected Git history.
- The separate `companyos-staging` project `rotzhzoghbumtrgzlsmr` is `ACTIVE_HEALTHY`, but currently has no public tables and no migration records. It is an empty staging database, not yet a faithful Production schema clone.
- Security advisors currently report 18 RLS-enabled tables without policies, one mutable function search path on `public.match_knowledge_chunks`, the `vector` extension in `public`, and disabled leaked-password protection. The knowledge search function is not SECURITY DEFINER, but its function-level search_path is unset.
- Performance advisors report 58 foreign keys without covering indexes. Treat these as candidates for workload-aware review, not an instruction to add all indexes blindly; advisor output also includes unused-index notices on a database with limited activity.
- A schema-only Prisma alignment fix was committed on the isolated branch as `f097e3140ef101c131ee761cb4fcb1f8ddb2908a`; it does not apply DDL or change either database. CI run `46244322833` passed unit tests and TypeScript after this change.
- No user data, schema, grants, policies, extensions, migrations, or Production settings were changed during this snapshot.

The migration recovery gate remains closed. Do not apply an inferred baseline, run `prisma migrate deploy`, `prisma db push`, `supabase db push`, or use `prisma migrate resolve` until the exact existing schema and migration provenance have been reconciled and a reviewed recovery plan has been tested against staging.
### MFA enforcement and recovery UX review

A code-path review found that middleware originally enforced the AAL2 challenge only for a subset of dashboard routes. The dashboard route-group layout independently checked authentication but did not check the MFA assurance level. Routes such as `/sales`, `/marketing`, `/executive`, `/assistant`, `/integrations`, and `/knowledge` could therefore bypass the middleware's MFA redirect if visited directly by a signed-in AAL1 session.

Branch remediation:
- Expanded the middleware protected-route matcher to cover every current dashboard page path.
- Added a second AAL2 check in the shared dashboard layout as defense in depth for future pages.
- Both middleware and dashboard layout now fail closed if Supabase returns an error while checking the session's assurance level; the middleware responds with a non-cacheable 503 instead of allowing the protected request through.
- The MFA challenge route now requires an authenticated, email-verified user and returns a non-cacheable 503 if its AAL check fails.
- Added unit tests for protected and unprotected route classification.
- Updated the MFA challenge page to let users select among multiple verified TOTP factors and to constrain its post-verification redirect to a same-origin path.
- Applied validated internal redirect destinations consistently across password, Google, Microsoft, GitHub, passkey, and magic-link sign-in flows to prevent open redirects.

A separate recovery-UX defect was found: the settings UI generated custom backup codes and told users they could use them if they lost their authenticator, but no code-redemption endpoint existed. Current Supabase Auth documentation states that it does not issue recovery codes and recommends registering a second TOTP factor instead ([Supabase MFA documentation](https://supabase.com/docs/guides/platform/multi-factor-authentication)). The branch now removes the unsupported custom backup-code endpoint and changes the settings UI to support registering an additional authenticator factor. The database's legacy `user_security.backupCodes` column is not dropped or modified; schema cleanup must wait for migration reconciliation.

CI run `46186035289` passed unit tests and TypeScript for the MFA fail-closed middleware/layout changes and authenticated MFA-challenge routing. CI run `46185788685` passed the consistent internal-redirect validation across login methods. These are code-level checks, not end-to-end proof; real password, magic-link, OAuth, and passkey sign-in flows still require staging verification, including direct navigation to every dashboard route.
 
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


### Follow-up advisor and privilege verification (2026-11-29)

A second read-only pass confirmed the current Supabase advisor findings and clarified the database ACL issue:

- The security advisor reports 18 tables with RLS enabled but no policies, matching the policy inventory above.
- The security advisor reports one function with mutable search path: `public.match_knowledge_chunks(query_embedding vector, match_organization_id uuid, match_count integer, match_category text)`. Its `prosecdef` flag is false and its function-level `search_path` is unset. This is not a SECURITY DEFINER function, but its search-path configuration should still be made explicit in a reviewed forward migration after checking all referenced objects and callers.
- The security advisor reports the `vector` extension installed in `public`. Do not relocate it until all vector columns, operators, indexes, and function dependencies have been tested on staging.
- Supabase Auth leaked-password protection is disabled. This is an Auth configuration issue, separate from SQL migrations; enablement should be reviewed and tested for signup/password-change UX before changing Production settings.
- The health advisor returned no lints in this snapshot.
- The catalog confirms the broad ACL is not limited to a handful of anomalous tables. Sample table ACLs for `users`, `organizations`, `agent_memories`, and `cloned_voices` grant `arwdDxtm` to both `anon` and `authenticated` (and `service_role`). PostgreSQL default privileges for tables created by both `postgres` and `supabase_admin` in `public` also grant the same broad privilege set to these roles. This means the issue is systemic and may recur on newly created tables unless defaults are corrected.
- Do not infer that the Data API exposes every SQL privilege. In particular, PostgREST does not provide a normal table endpoint for issuing `TRUNCATE`; nevertheless, broad INSERT/UPDATE/DELETE grants still make the exact RLS policies and exposed API surface critical. A separate controlled test is required to establish effective reachability. No ACL or default-privilege changes were made.

The empty staging project is confirmed `ACTIVE_HEALTHY` in `eu-west-1`, with zero public tables and zero migration records. It is safe as a disposable schema-validation target only after its baseline has been reconstructed and reviewed; it is not currently a faithful clone and must not be treated as production-equivalent.

Performance advisor findings include 58 foreign keys without covering indexes. These are review candidates, not a blanket instruction to add indexes. Index selection must be based on FK access patterns, query plans, write overhead, and actual workload. The advisor also reports unused indexes; because the project has limited/young workload history, do not drop indexes solely on that signal.

No Production or staging schema, data, grants, policies, extension placement, Auth settings, or migration records were changed during this follow-up.
