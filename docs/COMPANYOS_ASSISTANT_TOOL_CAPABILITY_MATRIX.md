# CompanyOS Assistant Tool Capability Matrix (Proposed)

**Status:** approved by the product owner on 2026-11-29. Runtime enforcement is implemented on the isolated review branch. The shared policy drives all 90 mapped core assistant tools, knowledge-base administration, and all 10 existing system-role RBAC permission keys. Latest CI passed. This branch is not merged or deployed. **Source inventory:** 90 assistant tool definitions in src/lib/assistant/tools.ts; 90 explicit mutating flags. Full-file comparison confirms every mutating tool is included in OWNER_ADMIN_ONLY or MEMBER_MUTATIONS in src/lib/assistant/authorization.ts. Earlier 75-tool count and stale-name claims are superseded; they resulted from an incomplete text-matching window.

## Proposed role grants

| Capability | OWNER | ADMIN | MEMBER | VIEWER |
|---|---:|---:|---:|---:|
| knowledge.read | Yes | Yes | Yes | Yes |
| knowledge.manage | Yes | Yes | No | No |
| organization.read | Yes | Yes | Yes | Yes |
| organization.manage | Yes | Yes | No | No |
| member.read | Yes | Yes | Yes | Yes |
| member.invite / member.role.assign | Yes | Yes | No | No |
| ownership.transfer | Yes | No | No | No |
| activity.read / notifications.read | Yes | Yes | Yes | Yes |
| notifications.manage | Yes | Yes | No | No |
| profile.self.manage | Yes | Yes | Yes | Yes |
| security.manage | Yes | Yes | No | No |
| reports.read / ceo_memory.read | Yes | Yes | Yes | Yes |
| reports.generate / ceo_memory.manage | Yes | Yes | No | No |
| crm.read / sales.read / marketing.read | Yes | Yes | Yes | Yes |
| crm.write / sales.write / sales.prepare / marketing.prepare | Yes | Yes | Yes | No |
| marketing.publish | Yes | Yes | No | No |
| agent.collaborate | Yes | Yes | Yes | No |
| integration.email.read / send | Yes | Yes | No | No |
| integration.calendar.read / write | Yes | Yes | No | No |
| ai.media.generate | Yes | Yes | No | No |
| web.research | Yes | Yes | Yes | Yes |

These grants are a proposed starting point, not approved policy. Product-owner review is required for reports, CEO memory, CRM visibility, personal Google integrations, and ADMIN security authority. Personal integrations must be authorized against the user's own connected account, not solely organization role. No finance capability is mapped because no finance assistant tool exists in this inventory.

## Complete mapping of 90 tools

| Capability | Tools (current mutating flag) |
|---|---|
| knowledge.read (false) | search_knowledge_base, list_documents |
| web.research (false) | search_web |
| organization.read (false) | get_organization_settings |
| member.read (false) | get_members |
| activity.read (false) | get_activity_logs |
| notifications.read (false) | get_notifications |
| ai.media.generate (true) | generate_image, edit_image |
| reports.read (false) | list_executive_reports, get_executive_report |
| reports.generate (true) | generate_executive_report, generate_strategic_plan, generate_risk_analysis, generate_marketing_report |
| ceo_memory.read (false) | list_ceo_memories |
| ceo_memory.manage (true) | remember_ceo_insight |
| member.invite (true) | invite_member |
| member.role.assign (true) | change_member_role |
| ownership.transfer (true) | initiate_ownership_transfer |
| organization.manage (true) | update_organization_name |
| security.manage (true) | update_security_settings |
| notifications.manage (true) | update_notification_settings |
| profile.self.manage (true) | update_profile |
| knowledge.manage (true) | create_knowledge_document, create_document_draft, update_document_content, delete_knowledge_document |
| sales.read (false) | get_sales_pipeline_summary, get_pipeline_stages, list_deals, get_deal, list_sales_tasks, list_follow_ups, list_communication_logs, summarize_conversation, predict_conversion, analyze_lost_deals, find_reactivation_candidates |
| crm.read (false) | list_crm_companies, list_contacts, list_leads, get_lead |
| crm.write (true) | create_crm_company, update_crm_company, create_contact, create_lead, update_lead, delete_lead |
| sales.write (true) | convert_lead_to_deal, create_deal, update_deal, create_sales_task, update_sales_task_status, create_follow_up, complete_follow_up, log_communication |
| sales.prepare (false/true) | qualify_lead, recommend_next_action, draft_outreach_message, draft_followup_message (false); generate_quotation, generate_proposal (true) |
| agent.collaborate (false/true) | list_agent_messages (false); send_agent_message (true) |
| marketing.read (false) | get_marketing_profile, list_campaigns, get_campaign, list_content_items, get_content_item, list_competitors, analyze_competitor, analyze_marketing_performance |
| marketing.prepare (false/true) | generate_marketing_strategy, generate_campaign_plan, generate_content_strategy, draft_content (false); update_marketing_profile, create_campaign, update_campaign, update_campaign_metrics, create_content_item, update_content_item, create_competitor, update_competitor (true) |
| marketing.publish (true) | publish_content |
| integration.email.read (false) | list_emails |
| integration.email.send (true) | send_email |
| integration.calendar.read (false) | list_calendar_events |
| integration.calendar.write (true) | create_calendar_event |

## Critical policy distinctions

- Mutating is a confirmation/side-effect classification, not a complete authorization model. A tool can be mutating but only prepare a draft; another can cause an external irreversible action.
- OWNER and ADMIN currently pass all mutating assistant tools by default. The capability system should replace this broad default with explicit grants.
- Ownership transfer must remain OWNER-only, regardless of ADMIN permissions.
- publish_content, send_email, and create_calendar_event are external actions. Require explicit capability, confirmation, target validation, and execution-time authorization.
- generate_image/edit_image incur paid usage; retain confirmation and add budget/usage controls separately.
- generate_quotation/generate_proposal are saved outputs; confirm whether they are drafts or legally/financially binding commitments before granting wider access.
- send_agent_message records a message; it does not prove a worker was awakened, assigned work, or completed a task. Do not label it agent execution.
- Read tools still need tenant scoping. Reports and CEO memory may contain sensitive data; Viewer/Member read access requires explicit product approval.
- There are no finance assistant tools in the 90-tool inventory. Do not grant finance operations based on role labels alone.

## Shared-policy implementation boundary

The single source of truth is `src/lib/capability-policy.ts`. Every runtime assistant tool definition now carries an explicit `capability` field; unmapped tools carry `null` and are denied at the execution boundary.

The same role-grant resolver is now used by:
- Assistant tool authorization, including the chat pre-check and execution-time re-check
- Knowledge-base administration authorization
- System-role checks for all 10 existing Prisma RBAC permission keys; custom organization roles continue to use their stored database grants

System-role permission sets are derived from the shared capability policy instead of maintaining a second hard-coded grant list. Role creation now fails before inserting roles if any required permission key is missing, rather than silently dropping that permission.

This is not yet a complete database-wide authorization migration. PostgreSQL RLS and Supabase Storage policies remain independent enforcement layers and have not been changed. Integration-specific API authorization outside the mapped RBAC permissions also remains to be audited and migrated. No SQL, migrations, staging database writes, or Production changes were made.

## Runtime coverage boundary

The central assistant authorization gate now resolves the explicit capability map before dispatch. Unknown tool names fail closed; the old mutating-flag shortcut and broad OWNER/ADMIN default have been removed.

The approved matrix maps all 90 core tools defined directly in `src/lib/assistant/tools.ts`. The runtime registry also imports 29 additional integration tools that are not covered by this approved matrix. Those 29 currently fail closed for every role until their account-ownership model, data sensitivity, external side effects, and role grants are explicitly reviewed:

- Google Drive: `list_drive_files`, `read_drive_file`
- YouTube: `get_youtube_channel`, `list_youtube_videos`, `get_youtube_video`, `search_youtube_videos`, `list_youtube_comments`, `get_youtube_analytics`
- Video: `generate_video`, `check_video_status`, `get_video_budget`
- YouTube Live: `create_youtube_live_broadcast`, `list_youtube_broadcasts`, `get_youtube_stream_info`, `transition_youtube_broadcast`, `upload_youtube_video`
- AdSense: `get_adsense_report`, `list_adsense_payments`, `list_adsense_sites`
- Meetings: `create_google_meet`, `create_zoom_meeting`, `list_zoom_meetings`, `delete_zoom_meeting`
- Presenter: `list_presenter_avatars`, `list_presenter_voices`, `generate_avatar_video`, `check_avatar_video`, `get_avatar_budget`, `save_avatar_video_to_drive`

Gmail and Calendar remain in the mapped 90-tool set. Their executors obtain OAuth tokens using the authenticated caller's user ID, so the role grant does not substitute for connected-account ownership.

## Adoption gates

1. Product owner approves the role grants and sensitive read scopes.
2. Every tool definition gains a required capability field; missing/unknown capabilities fail closed.
3. Assistant tools, API routes, and knowledge authorization use one shared capability resolver.
4. Personal integrations use user-scoped grants and OAuth ownership checks.
5. Every execution boundary revalidates active membership, selected organization, target record tenant, and capability.
6. RLS and Storage policies independently enforce tenant boundaries; service-role routes must authorize before privileged access.
7. Add exhaustive table-driven tests for all 90 tools x four roles, plus API tests for unauthenticated, no membership, inactive membership, wrong role, wrong tenant, and success.
8. No migrations, staging SQL, Production changes, merges, or deployments are authorized by this document.
