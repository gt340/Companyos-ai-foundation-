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


## Detailed RLS policy audit — 2026-11-29

A direct parse and inspection of all policy DDL in the exported SQL confirms **40 policies**:
- 35 use PostgreSQL's default `FOR ALL`.
- 3 are `FOR SELECT`.
- 1 is `FOR INSERT`.
- 1 is `FOR UPDATE`.
- 39 omit an explicit `TO` clause and therefore target `PUBLIC`; only `prompt_templates_authenticated_read` explicitly targets `authenticated`.

### Critical authorization-design finding

The 35 `FOR ALL` policies are not equivalent to role-based authorization. The 30 organization-membership policies use the same condition for `USING` and `WITH CHECK`: the row's `organizationId` must belong to an active membership for `auth.uid()`. They do not inspect membership role, permission records, or an action-specific capability.

Consequently, if a client role has the corresponding SQL privileges, any active member can generally SELECT, INSERT, UPDATE, and DELETE organization rows covered by those policies. This includes high-impact areas such as finance records, approval requests, agent configuration/memory/action logs, CRM, marketing, and sales records. The policy is tenant-scoped, but not role-scoped. This is a **critical design gap** relative to the application's Owner/Admin/Member/Viewer authorization model.

The database policy itself does not prove an exploit is reachable from the UI: actual table grants, exposed API paths, and server-only access still matter. However, the exported grants currently give both `anon` and `authenticated` ALL table privileges, so the combination must be treated as a serious exposure until corrected.

### Specific policy findings

1. **Organization-wide ALL policies (30 tables):** convert to explicit `TO authenticated` policies only where direct PostgREST access is intentionally retained, and split SELECT/INSERT/UPDATE/DELETE by role and business permission. For tables used only through Prisma, remove client grants and do not create replacement client policies. A generic active-membership predicate is not a substitute for role checks.
2. **`prompt_templates_authenticated_read`:** permits every authenticated user to read every prompt template (`USING (true)`). Confirm whether templates are intentionally globally readable; otherwise move reads to server-side access or scope the policy to the intended audience. No writes are permitted by this policy alone.
3. **`memberships_select_own`:** SELECT-only and self-row scoped. It does not expose other members through this policy, but organization/team administration should remain server-side unless a carefully scoped read is required.
4. **`google_connections_own_row`:** ALL operations on a user's own row, because the policy omits `FOR`. This permits self-row insert/update/delete if table grants allow it. Confirm whether client-side mutation is actually needed; OAuth token material should not be broadly readable from the client.
5. **`passkeys_self`, `user_security_self`, `user_sessions_self`, `webauthn_challenges_self`:** each is ALL operations on the caller's own row, not a narrow SELECT policy. This is too broad for authentication challenge state and session/security audit data. Prefer server-only writes and tightly scoped reads; challenge generation and one-time consumption must be server-controlled and atomic.
6. **Ownership transfer policies:** INSERT checks only that `currentOwnerId = auth.uid()`, not that the caller is the organization's current owner. UPDATE allows either current owner or target user and does not restrict which columns/status transitions they can change. The route currently checks owner and target email, but the database policy does not independently enforce the full transfer state machine. Move transfer mutations to a server-only path with atomic conditional updates and explicit authorization; do not grant direct client writes.
7. **Report sections:** policy scopes through a report belonging to an active organization membership. It is tenant-scoped but still `FOR ALL`, so it inherits the same role-level over-permission.
8. **Policy target roles:** 39 policies default to `PUBLIC`. Even where `auth.uid()` currently makes anonymous access evaluate to no matching row, explicit `TO authenticated` is safer and clearer. Do not grant anon table/function access.

### Function review: `public.match_knowledge_chunks`

The function is SQL and STABLE, with no `SECURITY DEFINER` clause (therefore invoker-security). It joins `knowledge_chunks` to `knowledge_documents`, filters by the caller-supplied organization ID, READY status, and optional category, and returns chunk content and document metadata. The current knowledge search route authenticates the user, resolves the active organization server-side, and caps requested match count at 20 before calling the RPC.

The invoker-security choice is appropriate: keep it that way. However:
- Revoke default/public execution and grant EXECUTE only to `authenticated` if the RPC remains a direct authenticated endpoint.
- Keep underlying table privileges and RLS consistent with invoker execution; test that a caller cannot retrieve another organization's chunks by supplying a different organization UUID.
- Set a safe function-level search_path (or fully qualify all referenced objects; current table references are already schema-qualified) as defense in depth.
- Consider a defensive server-side cap and validation in the function itself, not only in the route, if other callers can invoke the RPC.
- Preserve the current source-compatible `public.vector` type/opclass until an explicit extension-schema migration is designed and tested.

### Required remediation before Staging baseline

- Do not carry the 35 `FOR ALL` policies forward unchanged.
- Default client roles to no table privileges. Add only the specific authenticated SELECT/RPC privileges proven necessary.
- Keep organization/role authorization in the server layer for Prisma-backed operations; database grants should not bypass it.
- Convert passkey, challenge, session, security, OAuth-connection, and ownership-transfer writes to server-only service-role or narrowly privileged server operations, with atomic state transitions.
- Add integration tests for cross-tenant denial, role matrix enforcement (Owner/Admin/Member/Viewer), anonymous denial, and sensitive-state mutation denial.
- Re-audit the exact final policy and grant DDL before applying to Staging.

No changes were made to any database. This section is an audit finding and remediation requirement, not an approved migration.


## Additional route-level confirmation

The following active-branch API handlers were inspected after the policy audit:

- `knowledge/documents` GET: authenticated cookie client performs SELECT on `knowledge_documents`; returns document metadata and creates signed Storage URLs.
- `knowledge/search` POST: authenticated cookie client calls `match_knowledge_chunks`; server resolves the active organization and caps requested match count at 20.
- `knowledge/upload` and `knowledge/upload-url`: write paths use service-role client after explicit membership and `canManageKnowledgeBase` authorization checks.
- `knowledge/documents/[id]` DELETE: service-role read/delete after the same explicit authorization check.
- Passkey registration options/verification: authenticated cookie client reads `passkeys`, inserts/deletes `webauthn_challenges`, and inserts a verified `passkeys` row.
- Passkey authentication options/verification: service-role client performs user/passkey lookup, challenge creation/deletion, counter update, and `user_sessions` insertion.
- Ownership transfer has two acceptance implementations: `workspace/transfer-ownership/accept` uses the authenticated cookie client for transfer row read/update; `workspace/transfer-ownership` uses service-role for those same operations. Initiation uses authenticated cookie-client INSERT/UPDATE. These duplicate paths should be consolidated into one server-authorized implementation.
- Google and Zoom connection routes use Prisma for connection persistence; they do not establish a need for client-side PostgREST table grants. The OAuth callbacks re-check user identity/state and Zoom additionally re-checks owner/admin permission.
- Profile, organization, onboarding, invitations, workspace settings/members, activity logs, notifications, and assistant tools inspected here use Prisma for application data. The Supabase cookie client in those routes is used for authentication, not direct table CRUD.

### Direct-client access allowlist — provisional only

The current source evidence supports only a narrow direct PostgREST surface:
- `knowledge_documents`: SELECT for authenticated users, constrained to active organization; retain only if this route continues to query it directly.
- `match_knowledge_chunks`: EXECUTE for authenticated users only; keep function invoker-security and verify underlying RLS.
- `passkeys` and `webauthn_challenges`: current code does use authenticated direct operations, but the recommended remediation is to move registration challenge writes/consumption and credential insertion behind server-side service-role operations. Do not carry forward the current ALL self-row policies.
- `ownership_transfers`: current initiation and one acceptance route use authenticated direct writes/reads, but duplicate implementations exist and policy checks are insufficient. Consolidate and move all transfer table operations behind server authorization before granting client access.

All other reviewed route data operations are Prisma-backed or service-role server operations. This is a route-level source audit, not a guarantee that no browser component or server action elsewhere uses PostgREST; the final client allowlist remains provisional until the whole repository's client components and server actions are scanned.

### Newly confirmed cleanup item

There are two competing ownership-transfer acceptance routes with different database privilege paths. Consolidate to a single service-authorized path and implement a conditional, atomic state transition so a pending transfer can be accepted once only, by the intended target email, before expiry. Do not grant direct client UPDATE on `ownership_transfers`.


## Browser-component access scan — additional confirmed findings

A follow-up inspection of dashboard client components found direct Supabase access not covered by the earlier API-route review:

- `src/components/security/passkeys-section.tsx` is a client component. It calls `auth.getUser()`, then directly SELECTs `passkeys` filtered by `userId`; its remove action directly DELETEs by passkey row ID. This requires a client-facing read/delete path today. The safer target is an authenticated API route that returns only display metadata and performs deletion after verifying ownership server-side. Credential public keys and other authenticator material should never be returned to the browser.
- `src/components/security/sessions-section.tsx` is a client component. It directly SELECTs active `user_sessions` rows for the current user and directly UPDATEs `revokedAt` by session ID. This should move behind server endpoints. Session revocation should verify ownership and revoke the underlying auth/session credential where applicable; merely timestamping a database row is not proof that the session is invalidated.
- `src/app/(dashboard)/profile/page.tsx` uploads avatar images directly to the Supabase Storage `avatars` bucket from the browser and obtains a public URL. This is a Storage-policy surface, not a table-grant requirement. Verify bucket visibility, object path ownership, MIME/size restrictions, overwrite behavior, and whether public reads are intended. Do not conflate Storage object policies with PostgREST table grants.
- `src/components/security/two-factor-section.tsx` uses Supabase Auth MFA APIs directly. This is an Auth API flow, not direct PostgREST table access; retain only with assurance-level enforcement and end-to-end testing of enrollment, verification, unenrollment, and required-AAL behavior.

The inspected client components therefore establish direct access paths to `passkeys`, `user_sessions`, and Storage bucket `avatars`. The provisional direct-client allowlist above must be revised: after moving passkey/session data operations behind server routes, neither table should require browser PostgREST grants. The avatar bucket needs a separate Storage policy review.

### Scan completeness limitation

This pass inspected the security components, profile/settings/knowledge dashboard pages, Supabase client/server helpers, and RBAC helper. It did not complete an exhaustive fetch-and-grep of every TypeScript source file; the connector's bulk retrieval limit prevented that batch. Therefore, do not label the whole-repository client access scan complete. Remaining work is to inspect all other client components, hooks, and any server actions for `.from(`, `.rpc(`, Storage calls, and `'use server'` entry points before finalizing the grant matrix.


## Additional dashboard and shared-component scan

A further source pass inspected the remaining dashboard client components, shared layout components, authentication buttons/forms, user hook, and dashboard server-rendered pages.

Confirmed findings:
- `src/components/layout/topbar.tsx` and `src/hooks/use-current-user.ts` use Supabase Auth client APIs only (sign-out, getUser, and auth-state subscription); no direct table or RPC access was found in those files.
- Magic-link and Google/GitHub/Microsoft sign-in components use Supabase Auth APIs only; they do not establish PostgREST table grants.
- Dashboard activity logs, executive, integrations, marketing, notifications, and sales server-rendered pages call the server Supabase client for `auth.getUser()`, then use Prisma for application data. No direct `.from()` or `.rpc()` access was found in those page files.
- The inspected dashboard navigation, shell, quick-action, recent-activity, stat-card, workspace-switcher, onboarding wizard, and invitation acceptance components showed no direct PostgREST table/RPC or Storage calls.
- The assistant page calls authenticated application API routes for attachment extraction, knowledge upload, chat, and action execution; it does not directly query Supabase tables.

This corroborates that the direct PostgREST exceptions identified so far are concentrated in knowledge document listing/search, passkey and session UI flows, and the ownership-transfer routes previously identified. Avatar upload remains a separate Storage API exception. Supabase Auth operations are not equivalent to PostgREST table access.

### Remaining audit boundary

This is still a source-file inspection, not a fully automated exhaustive repository scan. The remaining files in API handlers, utility libraries, auth pages, and any unexamined source modules must be checked for direct PostgREST and Storage operations, including dynamically constructed table names. The repository's server-action surface also needs an explicit scan for `'use server'` directives. Do not finalize the client grant matrix until that check is complete.


## Critical additional finding: assistant tool executors use user-scoped PostgREST for writes

Inspection of `src/lib/assistant/tool-executors.ts` shows that the earlier direct-client allowlist was incomplete. This file is server-side, but it creates the cookie/session Supabase client (not the service-role client) and performs direct PostgREST operations. These are authenticated-user database operations, not Prisma operations.

Confirmed operations include:

- `knowledge_chunks`: INSERT for each generated/processed chunk in `embedAndStoreChunks`; DELETE of existing chunks during document-content replacement.
- `knowledge_documents`: SELECT, INSERT, UPDATE, and DELETE across document listing, URL ingestion, AI draft creation, content replacement, and deletion.
- `ownership_transfers`: UPDATE of pending transfers to CANCELLED and INSERT of new transfer rows during the CEO/assistant ownership-transfer tool.
- `match_knowledge_chunks`: RPC execution from assistant knowledge search and report-generation context.

These calls are performed inside server-side tool executors after the assistant tool authorization boundary (`executeTool` calls `assertPermission`), and the executor context is built from the authenticated user, active organization, and membership. This is materially safer than exposing these operations to arbitrary browser code, but it still relies on authenticated PostgREST grants and RLS policies. It also means the grant design cannot simply remove all authenticated write privileges from the knowledge tables without first migrating these executor operations to a server-only privileged data layer.

### Required design decision before grant matrix

Choose one consistent database access model for these operations:

1. **Preferred:** move server-side knowledge and ownership-transfer mutations to Prisma or a dedicated service-role repository. Keep explicit organization/role authorization in the server executor, validate resource ownership on every operation, and use transactions/atomic conditional updates for multi-row document/chunk changes and ownership transfer state changes. Then authenticated PostgREST grants can be narrowed to the proven remaining direct reads/RPC only.
2. **Alternative:** retain cookie-scoped PostgREST for selected server operations, but explicitly document every required operation and implement operation-specific RLS policies that enforce the full Owner/Admin/Member/Viewer capability model. This is harder to reason about and duplicates application authorization in SQL.

Do not grant blanket ALL on these tables as a shortcut. In particular, chunk replacement currently spans multiple operations (delete old chunks, insert new chunks, update document metadata) and should become transactional; partial failure can leave inconsistent knowledge content. Ownership-transfer cancellation plus insertion should also be atomic and must be protected against concurrent pending-transfer creation.

### Revised provisional PostgREST operation inventory

- `knowledge_documents`: authenticated SELECT in the documents API and assistant list tool; authenticated INSERT/UPDATE/DELETE in assistant tools; service-role writes in upload/delete API routes.
- `knowledge_chunks`: authenticated INSERT/DELETE in assistant tools; authenticated EXECUTE of invoker-security `match_knowledge_chunks`; verify any additional direct access in document processing helpers.
- `ownership_transfers`: authenticated INSERT/UPDATE in assistant tool initiation, plus direct operations in the previously identified initiation/acceptance API paths. Consolidate all writes into one server-authorized transactional implementation.
- `passkeys`: browser SELECT/DELETE and authenticated registration operations as previously documented; move behind server routes.
- `webauthn_challenges`: authenticated registration challenge operations in API handlers; move behind server-side atomic challenge claim/consume.
- `user_sessions`: browser SELECT/UPDATE and server-side authentication flow inserts; move reads/revocation behind server routes and verify revocation actually invalidates the credential.
- `avatars` Storage bucket: browser upload/public URL flow; review separately from SQL grants.

The direct-client allowlist is therefore not yet final. The server-side cookie-client usage above must be included in the grant matrix because RLS and grants apply regardless of whether the request originated in a browser or a server route.


### Knowledge processing helper and assistant role-gate cross-check

- `src/lib/knowledge/process-document.ts` uses a Supabase service-role client for document status updates and chunk inserts. It does not create another authenticated PostgREST grant requirement. However, its multi-step processing is not transactional: a failed batch can leave partial chunks, and the failure handler marks the document FAILED without explicitly deleting already-inserted chunks. Add idempotent replacement/cleanup or a staging-generation model before relying on it for consistent retries.
- `src/lib/assistant/authorization.ts` defines a server-side Owner/Admin-only set and a Member mutation allowlist, with Viewer restricted to profile edits. `executeTool` invokes this authorization before dispatch. This is useful application-layer enforcement, but it does not change the SQL policy fact: the database's 30 organization-membership policies do not independently enforce the role/capability matrix. Any other authenticated access path (including direct PostgREST calls) can bypass this tool-specific role gate if grants and RLS permit it.

### Security conclusion

CompanyOS currently has multiple authorization layers with different coverage:
1. Prisma-backed routes and assistant tool dispatch enforce application-level role/capability checks in server code.
2. Cookie-scoped Supabase PostgREST calls execute as the authenticated user and are subject to database grants and RLS, but the existing organization policies generally test membership only, not role.
3. Service-role operations bypass RLS and therefore must perform complete authorization and resource scoping in trusted server code.

The final migration must not rely on the assistant role gate as a substitute for RLS, nor rely on RLS as a substitute for authorization in service-role handlers. Every direct PostgREST operation needs an explicit caller, operation, tenant scope, and authorization proof in the access matrix.
