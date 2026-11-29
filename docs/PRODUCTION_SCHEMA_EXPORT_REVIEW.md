# CompanyOS Production Schema Export Review

**Review date:** 2026-11-29  
**Source workflow run:** [46257506298](https://github.com/gt340/Companyos-ai-foundation-/actions/runs/46257506298)  
**Source branch:** `security/ceo-action-hardening`  
**Source commit:** `5ddf18ab5b93d23fb0a072715eaf8989a3254259`  
**Artifact:** `companyos-production-schema` (9,970-byte ZIP; SHA-256 `51e66556968b9689770678b018dfd360fe9d33342adda3f23b9bbc01fea6eaa5`)  
**Staging project:** `rotzhzoghbumtrgzlsmr` (`companyos-staging`, eu-west-1)

## Export verification

The workflow completed successfully. All six job steps passed, including the schema-only export check and artifact upload. The downloaded ZIP contains one SQL file, `companyos-production-schema.sql` (103,159 bytes). Inspection found no `INSERT` statements or `COPY ... FROM stdin` data loads, and no apparent database URL/password patterns.

The export contains:
- 56 public tables
- 23 public enum types
- 54 indexes
- 188 table constraints
- 40 RLS policies across 38 tables
- RLS enabled on all 56 tables
- 1 SQL function (`public.match_knowledge_chunks`)
- No extension creation statements

## Staging readiness

Read-only inspection of the connected Numero Uno Ghana Supabase account confirmed:
- Project status: `ACTIVE_HEALTHY`
- PostgreSQL 17
- No public tables
- No recorded migrations
- `vector` is available as an extension but is not installed in this database

Staging is empty and suitable for a controlled baseline. No SQL has been applied.

## Blocking issues before baseline application

### 1. Overbroad object grants

The dump contains:
- 168 `GRANT ALL ON TABLE` statements: every one of the 56 tables is granted to `anon`, `authenticated`, and `service_role`.
- 3 `GRANT ALL ON FUNCTION` statements, including `anon` and `authenticated` on `match_knowledge_chunks`.
- 12 default-privilege statements granting ALL on future tables, sequences, and functions to `anon`, `authenticated`, and `service_role`.

These grants include privileges beyond normal application CRUD, notably `TRUNCATE`, `TRIGGER`, and `REFERENCES` on tables. RLS does not protect against `TRUNCATE`. The dump must not be applied verbatim. The baseline needs an explicit least-privilege grant matrix based on verified application access paths. Do not assume that granting every CRUD operation to every authenticated user is appropriate.

### 2. RLS policy scope

All 56 tables have RLS enabled. There are 40 policies across 38 tables; 18 tables have no policy and therefore default-deny ordinary roles under RLS:
`activity_logs`, `cloned_voices`, `companies`, `company_documents`, `invitations`, `notifications`, `organization_settings`, `organizations`, `permissions`, `role_permissions`, `roles`, `team_members`, `teams`, `users`, `video_budgets`, `video_generation_jobs`, `voice_usage_logs`, `zoom_connections`.

Most policies omit a `TO` clause and therefore target `PUBLIC` by default. The baseline review must scope client-facing policies to `authenticated` where appropriate and preserve service-only tables as service-only. Policies must be checked against the actual routes and client usage before grants are issued.

### 3. Vector extension dependency

The schema references `public.vector` and `public.vector_cosine_ops` in the knowledge embedding column/index and in `match_knowledge_chunks`, but the dump does not install the extension. Staging reports `vector` as available but not installed. Decide and test the extension schema placement before running dependent DDL. The source currently expects the `public` schema, so moving it to `extensions` requires consistently rewriting type and operator-class references and checking application SQL.

### 4. Function hardening

`public.match_knowledge_chunks` is a SQL, STABLE, invoker-security function (not SECURITY DEFINER) and uses schema-qualified table references. It has no fixed `search_path`; review whether to set a safe function-level search path as defense in depth. Keep it invoker-security unless a separately reviewed requirement proves otherwise.

## Baseline decision

**NOT APPROVED FOR APPLICATION YET.** The SQL export is a valid schema-only source snapshot, but it is not a safe ready-to-apply baseline because of the broad object/default grants and unresolved extension placement/access matrix.

## Required next steps

1. Map each table and function to actual application access paths (service-role server access versus authenticated direct client access).
2. Define explicit schema/table/function grants; do not grant `ALL` to `anon` or broad default privileges to client roles.
3. Scope RLS policies to intended roles and verify the 18 policy-free tables remain inaccessible to ordinary client roles.
4. Resolve vector extension placement and validate the HNSW index/function dependencies in an isolated SQL rehearsal.
5. Generate a reviewed staging baseline migration from the sanitized source, then apply only to the empty Staging project.
6. Verify schema object counts, constraints, indexes, RLS, policies, grants, and migration history after application.

## Change boundary

This review changed no Supabase database. Production was not modified. The source export is retained as a downloaded workflow artifact; this review document does not claim that a sanitized baseline migration has been generated or applied.


## Application access-path mapping (source review)

This mapping is based on the source branch at commit `5ddf18ab5b93d23fb0a072715eaf8989a3254259`. It is an application-code review, not proof of live PostgREST exposure or proof of the database role used by Prisma.

### Server-side Prisma data path

The repository's `src/lib/prisma.ts` creates a server-side PrismaClient using `DATABASE_URL`. The Prisma schema maps 47 models to 47 public tables. Reviewed examples confirm profile, activity-log, notification, ownership-transfer acceptance/initiation, organization/membership, and much of the CRM/agent/marketing/finance data path use Prisma from server routes or server-side code.

**Grant implication:** these tables do not need broad `anon` or `authenticated` table grants merely because the web application uses them. The runtime database identity and its effective grants must be verified from deployment configuration/connection behavior without exposing secret values. Prisma access is server-side; it must not be conflated with the browser's Supabase anon-key access.

### Direct Supabase/PostgREST paths confirmed in source

| Tables / RPC | Source path | Client and observed operation | Baseline implication |
|---|---|---|---|
| `knowledge_documents` | `src/app/api/knowledge/documents/route.ts` | Cookie-authenticated Supabase client reads rows scoped to active organization | Requires a deliberate authenticated read policy only if this direct read path remains; review signed storage URL behavior separately |
| `knowledge_documents` | `src/app/api/knowledge/documents/[id]/route.ts` | Server-side service-role client reads/deletes after explicit membership and knowledge-manager checks | Service-only mutation; do not grant client delete |
| `knowledge_chunks` | `src/app/api/knowledge/search/route.ts` via `match_knowledge_chunks` | Cookie-authenticated RPC; function is invoker-security in current dump | Explicitly scope function execution and underlying table access; test the actual RPC under authenticated and anon roles |
| `passkeys` | `src/app/api/security/passkeys/register-options/route.ts`, `register-verify/route.ts` | Authenticated cookie Supabase client reads existing credentials and inserts verified credentials | Self-user policies are required for this direct path; constrain columns/operations as tightly as practical |
| `webauthn_challenges` | same registration routes | Authenticated cookie Supabase client deletes old registration challenges, inserts a challenge, reads and deletes the challenge after verification | Sensitive authentication state; prefer moving all writes/consumption to service-role server operations with atomic one-time claim; do not expose broad authenticated table grants |
| `users`, `passkeys`, `webauthn_challenges` | `auth-options/route.ts`, `auth-verify/route.ts` | Service-role client performs pre-auth email lookup, passkey lookup, challenge writes/deletes, credential counter update | Service-only path; no anon/authenticated table grants needed for these operations |
| `user_sessions` | `auth-verify/route.ts` | Service-role client inserts a session audit row after passkey authentication | Service-only write |
| `ownership_transfers` | `src/app/api/workspace/transfer-ownership/initiate/route.ts`, `accept/route.ts` | Cookie-authenticated Supabase client updates/inserts/reads transfer rows; owner and target-email checks are in route code | Security-critical. Current RLS policies must be verified against every operation and token/target binding. Prefer service-role operations after server-side authorization, or prove the current authenticated policies cannot be abused |
| `cloned_voices`, `voice_usage_logs` | No use found on this active branch; known code is on separate unmerged `voice-tools` branch | Not an active-branch runtime dependency | Keep client roles denied; do not include voice tables in this baseline's client grant allowlist |

### Tables with no RLS policies

The export shows RLS enabled but no policies on 18 tables. Current code review indicates many are accessed through server-side Prisma rather than direct browser/PostgREST calls. This is consistent with default-deny client access, but does not prove that the server database connection is least-privileged. Keep them denied to `anon` and `authenticated` unless a specific direct Supabase path and a reviewed row policy are demonstrated.

### Provisional least-privilege grant policy

1. Revoke the dump's blanket `ALL` grants and broad default privileges from `anon` and `authenticated` in the staging baseline.
2. Grant schema usage and table privileges only for verified direct Supabase/PostgREST paths. Prefer narrowly scoped `SELECT`, `INSERT`, `UPDATE`, or `DELETE` rather than `ALL`; never grant `TRUNCATE`, `TRIGGER`, or `REFERENCES` to client roles.
3. Do not grant client roles execution on functions by default. Grant only the exact RPCs required, after reviewing function behavior and RLS interaction.
4. Keep service-role privileges managed by Supabase and do not attempt to replace them with broad custom defaults.
5. Keep tables accessed only by Prisma out of the client grant allowlist. Verify the effective Prisma database role separately.
6. For passkeys, WebAuthn challenges, ownership transfers, and other authentication/security state, prefer server-only service-role access behind explicit authorization and atomic operations. If the current direct cookie-client access is retained, prove row/column scope with integration tests before granting.
7. Apply no policy/grant changes to Production as part of this work.

### Remaining verification before generating migration SQL

- Enumerate every `.from(...)` and `.rpc(...)` call in the entire active branch, including shared helpers and server actions; this initial review covers the known sensitive paths but is not a complete automated repository-wide call graph.
- Verify deployment's Prisma connection role using configuration metadata or safe introspection, never by printing connection strings.
- Inspect every policy's full expression and role target, including the 40 current policies, and test access as `anon`, `authenticated`, and the server database identity.
- Confirm whether direct authenticated writes to `passkeys`, `webauthn_challenges`, and `ownership_transfers` are still necessary. Refactor to server-only operations before baseline if practical.
- Validate storage bucket policies separately; SQL table grants do not define Storage object access.

**Decision remains unchanged: no baseline SQL generated or applied.** The source map narrows the likely client-facing surface but does not yet justify a final grant script.
