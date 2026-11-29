# CompanyOS Ownership Transfer Atomicity Design

Status: design only; not implemented or deployed.
Target branch: `db/staging-baseline-review`
Scope: ownership-transfer initiation, acceptance, cancellation, expiry, and concurrency safety.

## Executive decision

The current implementation is not transactionally safe. It stores transfer state in Supabase's `ownership_transfers` table, changes organisation ownership and memberships through Prisma, commits those changes, and only afterwards marks the transfer ACCEPTED through Supabase. Initiation similarly cancels pending transfers, inserts a new transfer, and writes its activity log as separate operations.

The acceptance path has a real cancellation race: a request can read a PENDING transfer, a concurrent request can cancel it, and the first request can still change the organisation owner before its final status update. The final conditional status update does not undo the already-committed owner change.

**Required invariant:** a transfer state transition and every ownership/membership/audit mutation it authorizes must commit or roll back as one PostgreSQL transaction. No code path may change `organizations.ownerId` based on a transfer unless that same transaction has successfully claimed the transfer row.

## Evidence inspected

Repository branch `db/staging-baseline-review`:

- `src/app/api/workspace/transfer-ownership/route.ts`
- `src/app/api/workspace/transfer-ownership/initiate/route.ts`
- `prisma/schema.prisma`

Live Supabase project catalog was inspected read-only. The `public.ownership_transfers` table has:

- `id uuid` primary key
- `organizationId uuid`
- `currentOwnerId uuid`
- `targetEmail text`
- `targetUserId uuid null`
- `token text` unique
- `status text`, constrained to PENDING, ACCEPTED, CANCELLED, EXPIRED
- `createdAt timestamptz`, `expiresAt timestamptz`, `respondedAt timestamptz null`

It has foreign keys to organizations, current owner, and optional target user. Its current RLS policies permit the current owner or target user to update the row, without column-level restrictions. The table is not represented as a Prisma model in the current `prisma/schema.prisma`.

The Prisma schema maps `organizations`, `memberships`, `roles`, and `activity_logs` into the public schema. Prisma is configured with `DATABASE_URL` and `DIRECT_URL`. The actual deployed values/targets of those URLs were not inspected and must not be assumed to point at the same PostgreSQL database as the Supabase service client. Vercel environment-variable metadata confirms that `DATABASE_URL` and `DIRECT_URL` are configured for Production, Preview, and Development, alongside the Supabase URL and service-role key. Their encrypted values were deliberately not retrieved, so this confirms configuration presence but does not establish the database host or prove a cross-database split.

The connection-target evidence is internally inconsistent and remains unresolved. `.env.example` explicitly instructs operators to use Vercel Postgres (Neon-backed) for Prisma `DATABASE_URL` and `DIRECT_URL`. In contrast, `prisma/schema.prisma` says Supabase Auth owns `auth.users`, and comments in the Prisma schema describe several tables as created directly in Supabase. The Vercel project has both Prisma URL variables and Supabase URL/service-role variables configured for Production, Preview, and Development. The Vercel environment API did not return the encrypted Prisma URL values, so the actual host/database cannot be safely identified from this inspection. A read-only query against the connected Supabase project identified its database as `postgres`, PostgreSQL 17.6, on the Supabase cluster. This identifies the Supabase side only; it does not prove where Prisma connects. Treat the Neon reference in `.env.example` as a configuration warning, not proof of the deployed target.

The repository's expected `supabase/migrations/20260829190557_ownership_transfers.sql` and `20260830060652_ownership_transfers_rls_fix.sql` paths were not found at the inspected branch paths. The live catalog is therefore the source of the schema facts above for this review; historical migration SQL still needs recovery from the production migration ledger before any migration is authored.

## Blocking architecture verification

Before implementation, prove that the deployed Prisma `DATABASE_URL` and Supabase connection resolve to the same PostgreSQL database, not merely the same Supabase project name or environment.

Use a temporary, non-secret diagnostic that returns only safe identity metadata from each connection, such as database name, current role, server address fingerprint, and a stable project/database identifier. Never log or expose connection strings, passwords, access tokens, or full host credentials.

- If both clients target the same PostgreSQL database, implement one database-side transaction and invoke it through one connection/client. Preferred: a narrowly scoped PostgreSQL function called from the server using the Supabase service-role client, or a Prisma transaction issuing raw SQL for all involved tables. Do not split the transaction across Supabase and Prisma clients.
- If they target different databases, a PostgreSQL function cannot atomically update both. Stop and resolve the architecture first: consolidate the affected records into one database, or redesign the operation as a durable saga with an outbox and reconciliation. Do not claim atomicity across independent databases.

## Transaction and locking protocol

All transfer lifecycle operations must use the same lock order:

1. Resolve the transfer's organization ID from its immutable transfer ID/token.
2. Lock the organization row with `SELECT ... FOR UPDATE`.
3. Lock the transfer row (or all pending rows for that organization in deterministic ID order) with `SELECT ... FOR UPDATE`.
4. Re-read and validate every state and identity predicate after the locks are held.
5. Perform the lifecycle transition, owner update, membership changes, and activity log insert in the same transaction.
6. Commit once. Any exception, failed row-count assertion, constraint violation, or audit insert failure rolls back every change.

The organization lock serializes acceptance, cancellation, expiry, and replacement for the same tenant. The transfer row lock protects the individual state transition. Consistent lock order reduces deadlock risk.

## Accept operation

Inputs: raw transfer token and authenticated actor identity obtained from Supabase Auth on the server. The caller must not supply an authoritative actor ID.

Within one transaction:

1. Resolve the transfer, lock its organization, then lock and re-read the transfer.
2. Require `status = 'PENDING'` and `expiresAt > clock_timestamp()`. If expired, transition PENDING to EXPIRED and return an expired result in the same transaction; do not change ownership.
3. Require authenticated email to be verified and equal to normalized `targetEmail`. Require `targetUserId` to be null or equal to the authenticated user ID. Prefer requiring verified email for acceptance.
4. Require `organizations.ownerId = currentOwnerId`. If not, reject as stale and do not change owner.
5. Require exactly one OWNER role and ADMIN role for this organization.
6. Claim the transfer by changing PENDING to ACCEPTED and setting `respondedAt` within the transaction. Since the row is locked, this claim is serialized; retain a conditional `WHERE status = 'PENDING'` predicate and assert one row changed.
7. Update `organizations.ownerId` with a compare-and-set predicate on the captured current owner; assert one row changed.
8. Upsert the recipient membership using the unique key `(userId, organizationId)`, setting OWNER and active. Avoid a read-then-create race.
9. Demote the previous owner's membership to ADMIN. Decide explicitly whether a missing previous-owner membership is a hard invariant failure or a repairable case; do not silently ignore it.
10. Insert `organization.ownership_transferred` activity log with previous owner, new owner, and transfer ID.
11. Commit. Return success only after commit.

The status update must not occur after the transaction. There must be no second Supabase write after ownership changes.

## Initiate / replace operation

Within one transaction:

1. Lock the organization row.
2. Verify the authenticated actor is still `organizations.ownerId`.
3. Validate and normalize target email; reject the current owner's own email.
4. Cancel all PENDING transfers for this organization, setting `respondedAt` consistently.
5. Insert the new PENDING transfer, capturing the current owner and target identity.
6. Insert `organization.ownership_transfer_initiated` activity log with target email and transfer ID.
7. Commit and return the transfer URL/token only after commit.

This makes replacement atomic. If insertion or audit logging fails, prior pending transfers remain pending because the transaction rolls back.

## Cancel operation

The cancellation path must use the same organization-first lock order. After locking and re-reading the transfer, verify the actor is still the current organization owner and transition only PENDING to CANCELLED. If acceptance committed first, cancellation must fail without changing the accepted transfer. If cancellation commits first, acceptance must observe CANCELLED and must not change ownership.

## Expiry operation

Expiry must be a conditional PENDING-to-EXPIRED transition based on database time (`clock_timestamp()`), not an application-server clock. It must never overwrite ACCEPTED or CANCELLED. If expiry is only checked during acceptance, acceptance can perform the transition atomically; if a scheduled cleanup exists, it must follow the same organization-first lock order.

## RPC security and RLS

If implemented as a PostgreSQL function:

- Use a fixed, safe `search_path` (for example, `pg_catalog, public`) and schema-qualify referenced tables.
- Use a narrowly privileged owner; do not make the function executable by PUBLIC, anon, or authenticated unless the function independently validates `auth.uid()` and all authorization requirements.
- Prefer server-only execution through service_role after the Next.js route has authenticated the user and passed the verified actor identity. The service-role key must remain server-side.
- Revoke direct INSERT/UPDATE/DELETE access and remove the broad `ownership_transfers_update` policy for anon/authenticated once all application paths use the controlled server operation. Retain only the minimum read access actually needed.
- Do not accept a caller-provided organization ID as authoritative. Derive it from the transfer row and validate all tenant relationships.
- Return structured result codes (invalid, expired, cancelled, stale owner, wrong recipient, already processed) rather than leaking internal SQL errors or recipient details.
- Audit events must be inserted in the same transaction; an audit failure must abort the transfer.

## Token handling

The current token is generated with 24 cryptographically random bytes (192 bits) and stored in plaintext. Entropy is strong, but a database read leak exposes usable transfer links.

Preferred follow-up hardening: store a SHA-256 token digest and compare the digest at lookup. Introduce this with a compatibility migration that safely handles outstanding PENDING transfers; do not silently invalidate valid links or store both raw and hashed tokens indefinitely. Token hashing is a separate security improvement and must not delay the transaction fix.

## Required concurrency and failure tests

Use real PostgreSQL integration tests, not mocks that merely call transaction callbacks concurrently.

1. Accept vs cancel: exactly one wins; owner and transfer state match the winner.
2. Accept vs accept on one token: exactly one succeeds; no duplicate audit event or membership.
3. Accept two different pending transfers for one organization: at most one succeeds; the second sees stale owner or inactive transfer.
4. Accept vs replacement initiation: replacement-first makes old token unusable; acceptance-first completes and initiation then fails because the actor is no longer owner.
5. Expiry boundary: `expiresAt <= clock_timestamp()` cannot transfer ownership.
6. Wrong email, unverified email, and mismatched `targetUserId`: no mutations.
7. Already-current owner / stale `currentOwnerId`: no duplicate or partial mutation.
8. Existing recipient membership: promoted exactly once; unique constraint preserved.
9. Missing or malformed role setup: transaction rolls back without changing transfer status or owner.
10. Injected activity-log failure: every mutation rolls back.
11. Initiation audit failure: new transfer is not created and old pending transfer is not cancelled.
12. Direct authenticated update attempt: RLS/grants prevent bypassing the controlled operation.
13. Retry after successful commit: deterministic already-processed response; no duplicate side effects.

## Rollout sequence

1. Verify database identity for Prisma and Supabase connections.
2. Recover and review the exact historical ownership-transfer migration SQL from the production migration ledger.
3. Add the new migration and database integration tests on an isolated staging database only.
4. Implement server routes as thin authentication/validation adapters around the single atomic operation.
5. Remove direct table mutation paths and tighten grants/RLS in the same controlled rollout.
6. Run concurrency, rollback, RLS, and tenant-isolation tests against staging.
7. Review production migration plan and rollback implications separately. Production rollout requires explicit approval.

## Current disposition

- Confirmed: current acceptance has a cross-client, cross-transaction race window.
- Confirmed: initiation ignores the cancellation update error and writes transfer, then audit separately.
- Confirmed: current table RLS update policy is broader than a status-only transition.
- Not verified: Prisma's deployed database target matches the Supabase project used by the transfer table.
- Not implemented: RPC, migration, token digest, tests, route refactor, RLS changes.
- No database writes or migrations were performed during this review.
