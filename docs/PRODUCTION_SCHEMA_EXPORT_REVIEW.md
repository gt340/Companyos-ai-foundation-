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
