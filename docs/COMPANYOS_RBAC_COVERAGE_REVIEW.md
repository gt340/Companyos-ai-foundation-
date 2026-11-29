# CompanyOS RBAC coverage review — 2026-11-29

**Source branch:** `security/ceo-action-hardening`  
**Source commit:** `5ddf18ab5b93d23fb0a072715eaf8989a3254259`  
**Review branch:** `db/staging-baseline-review`

## 1. Database-backed permission catalogue

The current `prisma/seed.ts` seeds exactly ten global permission keys:

- `organization.manage`
- `organization.delete`
- `company.edit`
- `team.manage`
- `member.invite`
- `member.remove`
- `role.assign`
- `billing.manage`
- `activity.view`
- `notifications.manage`

`src/lib/rbac.ts` assigns them as follows:

| Role | Assigned permission keys |
|---|---|
| OWNER | All ten |
| ADMIN | organization.manage, company.edit, team.manage, member.invite, member.remove, role.assign, activity.view, notifications.manage |
| MEMBER | company.edit, activity.view |
| VIEWER | activity.view |

The role assignment is performed when organization roles are created. `createDefaultRoles` queries the global permission table, maps matching keys, and silently filters missing keys out before creating role-permission rows. This means a missing seed record can create a role with fewer permissions than intended unless a test asserts the complete permission catalogue.

## 2. Coverage gap

The permission catalogue does not contain explicit capabilities for the application's major operational domains, including CRM, sales, marketing, finance, approvals, AI-agent configuration/memory/actions, knowledge-base administration, security, integrations, and report generation.

This does not automatically mean those operations are unprotected: some routes and assistant tools use separate hard-coded authorization checks. It does mean the database-backed RBAC model is not yet a complete, auditable source of authorization truth across the product.

## 3. Separate assistant tool authorization

`src/lib/assistant/authorization.ts` uses two hard-coded sets:

- Owner/Admin-only tools include organization controls, role/invitation changes, knowledge administration, executive/strategic/risk reports, selected memory operations, marketing report generation/publication, email sending, and calendar creation.
- Member mutation allowlist includes CRM records, sales tasks/follow-ups/communications, quotation/proposal generation, internal agent messaging, marketing profile/campaign/content preparation, and competitor records.

Ownership transfer is Owner-only. Viewers may update their own profile. For other tools, non-mutating operations are generally allowed for any recognized role unless the tool is in the Owner/Admin-only set; mutation is otherwise denied unless the role is Owner/Admin or the tool is explicitly in the Member allowlist.

The authorization boundary depends on the correctness of each tool's `mutating` classification in the tool definitions and on every execution path calling `assertPermission`. This is separate from database RLS and does not repair membership-only SQL policies.

## 4. Required design correction

Do not attempt to solve this by adding an unreviewed list of permissions or by making every existing table policy role-aware with a simplistic role-name check. First define an explicit capability catalogue that maps business actions to roles, then make each route/tool call a shared authorization service using that catalogue. For direct PostgREST access, enforce equivalent restrictions in RLS or remove client grants and keep access server-side.

Recommended minimum capability domains to design and test:

- organization, company, teams, membership, roles, invitations
- CRM and sales records
- marketing preparation versus external publication
- finance records versus money-moving actions and approvals
- AI agent configuration, memory, action execution, and approvals
- knowledge documents/chunks
- integrations and OAuth credential access
- security credentials, sessions, and recovery operations
- reports and activity/audit records

## 5. Test requirements

1. Assert all ten currently seeded permission keys exist before default role creation; fail closed if any are missing.
2. Assert the exact Owner/Admin/Member/Viewer permission sets at organization creation.
3. Test every assistant tool against all four roles, including its declared `mutating` classification.
4. Test API routes independently of the assistant tool gate.
5. Test direct PostgREST as anon and authenticated users, including Owner/Admin/Member/Viewer claims, cross-tenant identifiers, and unauthorized writes.
6. Verify service-role handlers perform explicit authorization and tenant scoping because service role bypasses RLS.
7. Verify finance approvals enforce amount thresholds and the required approver role atomically.

## 6. Decision

**RBAC is not yet a unified authorization system.** The database permission catalogue is too narrow for the application's implemented business domains, while assistant authorization is a separate hard-coded policy layer. Before baseline SQL is finalized, CompanyOS needs one documented capability matrix and tests proving that API routes, assistant tools, PostgREST policies, and service-role handlers enforce compatible decisions.

No source code or database behavior was changed by this review. This document records audit findings only.
