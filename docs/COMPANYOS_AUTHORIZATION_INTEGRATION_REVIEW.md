# CompanyOS Authorization Integration Review

**Review branch:** db/staging-baseline-review  
**Reviewed source ref:** db/staging-baseline-review at 05d71362e34f480131ceefa16931f52b42da49da  
**Scope:** assistant tool catalogue and authorization, selected API route authorization, workspace membership/ownership transfer, and current RBAC implementation.  
**Safety:** read-only source inspection. No database changes, deployment, merge, or production mutation.

## Executive finding

Authorization is implemented in three partially independent layers: (1) src/lib/rbac.ts, database-backed permission keys assigned to organization roles; (2) src/lib/assistant/authorization.ts, hard-coded role allowlists for assistant tools; and (3) individual API routes, using a mixture of permission-key checks, role checks, ownership checks, and authenticated-user checks. RLS is a fourth, separate enforcement boundary and remains independently necessary for direct PostgREST access.

## Assistant tool catalogue review

The current assistant catalogue contains 90 tool definitions identified by full-file source inspection. All 90 definitions have an explicit mutating boolean. Each definition has a mutating classification. executeTool calls assertPermission, which resolves the tool definition and invokes assertAssistantToolRole using that classification.

Observed behavior:
- Unknown or malformed roles fail closed.
- OWNER and ADMIN can perform every tool marked mutating.
- MEMBER can perform only names in MEMBER_MUTATIONS.
- VIEWER is read-only except update_profile.
- Read-only tools are generally available to all four known roles. The OWNER/ADMIN set only restricts a read if a name is placed there.
- Ownership-transfer initiation is explicitly OWNER-only in the helper, but the name is not present in the current 75-tool catalogue.
- Names in OWNER_ADMIN_ONLY that are stale/not present in the current catalogue: edit_image, initiate_ownership_transfer, create_document_draft, generate_executive_report, generate_strategic_plan, generate_risk_analysis, remember_ceo_insight, generate_marketing_report.
- send_agent_message remains in MEMBER_MUTATIONS but is not present in the current catalogue.
- No current mutating tool was found outside the two explicit allowlists during this source comparison. Future tools still require synchronized edits to the catalogue and policy helper, and OWNER/ADMIN currently receive broad mutation access by default.

## Required design correction

Replace name-based role sets with a typed capability field on every tool definition. Proposed vocabulary:
- knowledge.read, knowledge.manage
- crm.read, crm.write
- sales.read, sales.prepare, sales.commit
- marketing.read, marketing.prepare, marketing.publish
- organization.manage, member.invite, member.remove, role.assign
- security.manage
- integration.personal.manage
- finance.read, finance.prepare, finance.approve, finance.execute
- reports.read, reports.generate
- agent.configure, agent.memory.manage, agent.actions.approve

This is a proposed design vocabulary, not a claim that all these product capabilities are currently implemented. Each capability needs explicit role grants and each tool/route must declare its required capability. Sensitive external actions should additionally require approval and a separate execution-time authorization check.

## API route observations

Source paths reviewed in this pass include workspace organization/settings, workspace member role/removal, invitations, ownership-transfer initiate/accept, knowledge document list/delete, knowledge upload/upload-url, knowledge search, activity logs, notifications, profile, Google connection, and Zoom connection.

Positive controls observed:
- Workspace member PATCH/DELETE resolve the actor's active organization and check role.assign or member.remove against that organization's role permissions.
- Those handlers scope the target membership by the same organization ID and protect the OWNER membership from direct role change/removal.
- Workspace organization and settings PATCH handlers check organization.manage.
- Invitation creation checks member.invite.
- Knowledge upload, upload-url and document delete routes explicitly resolve membership and call canManageKnowledgeBase before using the service-role client.
- Zoom connect/disconnect routes call userCanManageZoom.
- Knowledge search passes the active organization ID to match_knowledge_chunks. The database function/RLS boundary still needs independent cross-tenant testing.

Policy fragmentation and risks:
- getPrimaryMembership selects the first active membership by join date. Its own comment says multi-organization switching is not built. Routes using this helper may operate on a different organization than a user's intended active workspace. Workspace organization/settings and invitations currently use this helper; align them with the explicit active-organization resolver and verify membership on every request.
- The assistant role helper is separate from database permission keys. A user can have one policy in the UI/API role-permission model and another in assistant execution.
- The knowledge-base authorization helper is a third role mapping. It should map to the same capability catalogue rather than maintaining its own role rule.
- Service-role writes bypass RLS. Their route-level membership and tenant checks are mandatory; service-role access is not itself authorization.
- The API review in this pass is targeted, not proof that every route in the repository has been exhaustively checked. Remaining routes need a systematic method/handler inventory and per-handler authorization classification.

## Ownership-transfer defect

The current POST /api/workspace/transfer-ownership/accept flow reads a pending transfer by token, checks expiry and recipient email, runs a Prisma transaction that changes memberships, changes the organization owner, and writes an activity log, then only after that transaction commits updates the transfer row to ACCEPTED through the cookie Supabase client.

The pending-to-accepted transition is not atomically claimed with the owner change. Two concurrent requests can both observe PENDING before either updates the transfer status. A failure in the final status update can leave ownership changed while the transfer remains PENDING. The initiate route also cancels prior pending transfers and inserts a new one through separate PostgREST calls rather than one atomic operation.

Required correction: implement a single server-side transaction or database RPC that atomically claims exactly one unexpired PENDING transfer, verifies recipient identity and current owner, performs the membership/owner transition, marks the transfer ACCEPTED, and writes the audit event. Use a conditional state transition (WHERE status = 'PENDING' AND expires_at > now()) and require exactly one affected row. Add concurrent acceptance and replay tests. Do not patch this until the transfer schema, constraints, and all duplicate acceptance paths are reconciled.

## Test gaps to close

Current authorization.test.ts tests broad role behavior, but it does not establish end-to-end route authorization or tenant isolation. Add:
1. Table-driven tests for every tool definition: each tool has a declared capability; each role's expected result is explicit; no unclassified tool is permitted.
2. Catalogue consistency tests ensuring every referenced tool exists and every tool capability exists in the central catalogue.
3. API route tests for unauthenticated, no-membership, inactive-membership, wrong-role, wrong-organization, and successful requests.
4. Cross-tenant tests proving IDs from organization A cannot be read, updated, deleted, or used in RPC calls by organization B.
5. Service-role route tests proving route-level checks happen before any privileged query or write.
6. Ownership-transfer tests for simultaneous accept attempts, expired tokens, wrong recipient, replay, transfer cancellation, and failures between state changes.
7. Tests for users with multiple active memberships to ensure all workspace routes consistently use the selected active organization.

## Staging / production guardrails

This is a source-review document only. Do not apply migrations or baseline SQL as part of this review. Do not run prisma migrate deploy, prisma db push, or Supabase migration application until the schema baseline and migration history are reconciled. Do not alter Production, merge this branch, or deploy without explicit approval.
