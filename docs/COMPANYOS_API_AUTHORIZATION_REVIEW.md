# CompanyOS API Authorization Review

**Review date:** 2026-11-29  
**Branch:** `db/staging-baseline-review`  
**Scope:** Application API route authorization and organization selection. This is a source-code review, not a production penetration test.

## Changes implemented on this isolated branch

1. `GET /api/activity-logs` now checks `activity.view` through the shared `hasPermission` resolver after confirming the caller's active membership. The approved system-role matrix currently grants `activity.view` to OWNER, ADMIN, MEMBER and VIEWER; custom roles must have the stored permission.
2. `POST /api/onboarding` now resolves the selected active organization and checks `company.edit` before updating its company profile. The approved matrix grants this to OWNER, ADMIN and MEMBER, but not VIEWER. A signed-in user with no organization can still complete first-time onboarding and create the initial owner organization.
3. Workspace organization updates, settings updates and invitations now resolve the selected active organization rather than silently using the user's earliest membership.
4. Those workspace writes now use the shared `hasPermission` resolver instead of reading persisted system-role permission rows directly.
5. Member role changes/removals now use the shared resolver for `role.assign` and `member.remove`.
6. `getMembership` now returns the associated organization/settings as well as role permissions, so selected-workspace handlers have the organization data they require.
7. `GET /api/workspace` now returns canonical shared-policy permissions for system roles so frontend permission gating does not rely on stale persisted role-permission rows.
8. Invitation acceptance now conditionally claims a still-PENDING, unexpired invitation inside the same Prisma transaction as membership creation and the join audit event. Concurrent/replayed requests that fail to claim one row are rejected; a unique-membership race returns 409.
9. All four passkey endpoints now derive the WebAuthn expected origin and RP ID from the configured `NEXT_PUBLIC_APP_URL`, not the incoming request host. The helper rejects missing/malformed URLs, credentials in the URL, and non-HTTPS public origins. Five focused tests cover the configuration rules.

## CI validation

Latest code validation for the changes above:
- Latest fully green workflow before the WebAuthn relying-party hardening: [46265055611](https://github.com/gt340/Companyos-ai-foundation-/actions/runs/46265055611)
- 14 test files passed
- 185 tests passed
- TypeScript type-check passed

The WebAuthn canonical-origin helper and its five focused tests are committed after that run. CI for the latest HEAD is running; the newer changes are not yet marked validated here.

No merge, deployment, database migration, SQL execution or Production change was performed.

## Remaining API authorization and integrity work

### 1. Workspace data exposure needs a product decision

`GET /api/workspace` returns organization member names/emails and pending invitation emails to every active organization member. This may be intended for collaboration, but pending invitee addresses and member directory visibility should be explicitly classified. Do not tighten it without a product decision because that would change current UI behavior.

### 2. Invitation acceptance concurrency

**Implemented on this branch:** `POST /api/invitations/[token]/accept` now conditionally claims a still-PENDING, unexpired invitation inside the same Prisma transaction as membership creation and the join audit event. Concurrent/replayed requests that cannot claim exactly one row are rejected. A unique-membership race returns 409 and rolls back the claim.

Remaining verification: add route-level concurrent acceptance tests against a database test harness. Existing unit tests do not yet exercise the database race.


### 3. Ownership transfer concurrency

**Not fixed; database transaction boundary required.** There are two acceptance implementations:
- `POST /api/workspace/transfer-ownership` uses a Supabase service-role client.
- `POST /api/workspace/transfer-ownership/accept` uses the authenticated Supabase client.

Both read PENDING before changing Prisma membership/organization ownership, then update the transfer row separately. Concurrent accepts can race; ownership can change while transfer status remains PENDING if the final status update fails. Initiation also cancels old transfers and inserts a new transfer in separate operations. The correct fix requires one atomic database transaction/RPC that claims exactly one unexpired PENDING transfer, validates the recipient and current owner, changes ownership/memberships, writes the audit event and sets ACCEPTED. Do not simulate atomicity with more separate API calls.

### 4. Passkey challenge lifecycle

**Implemented on this branch:** authentication and registration verification now consume the outstanding challenge in a single conditional delete operation and proceed only if the exact challenge they verified was deleted. Authentication also uses a compare-and-set on the stored authenticator counter. All four passkey endpoints use the configured canonical WebAuthn origin/RP ID rather than trusting the incoming Host header.

Remaining verification: add database-backed concurrent/replay tests. The existing five new unit tests cover only canonical RP configuration, not database races. Also review challenge creation's delete-then-insert sequence under simultaneous requests and ensure the production `NEXT_PUBLIC_APP_URL` is exactly the user-facing origin.

### 5. Multi-organization and system-role consistency

The workspace write routes reviewed here now honor the active organization cookie. Continue auditing all routes and assistant executors for any remaining first-membership selection or direct persisted system-role permission checks. UI permission lists should also reflect the shared policy for system roles, not stale persisted rows.

### 6. Service-role and database boundary

Service-role calls bypass RLS. Every such route must perform explicit user, organization, membership and capability checks before any write. PostgreSQL RLS and Supabase Storage policies have not been modified. The schema review's 18 RLS-enabled tables without policies and broad grants remain separate database-level risks; do not apply the production export directly to Staging.

### 7. OAuth scope and connection ownership

Google OAuth requests broad Gmail, Drive, Calendar, YouTube and AdSense scopes. Google connections are user-scoped and token access is keyed by the authenticated user's ID; Zoom is organization-scoped and has owner/admin checks. Continue validating per-tool scope minimization, token encryption, disconnect behavior and OAuth state lifecycle. The broad Google scopes create significant consent/security-review obligations before public distribution.

## Explicitly not done

- No production or staging SQL/RLS/Storage changes.
- No schema migration or Prisma migration.
- No change to `main`, no PR merge and no deployment.
- No assumption that every organization member should see every member/invitation detail.
