import type { RoleKey } from "@prisma/client";

/**
 * Shared CompanyOS capability policy.
 *
 * This is the approved assistant-tool role matrix. Tool names missing from
 * TOOL_CAPABILITIES are denied; do not add a fallback based on mutating.
 */
export type AssistantCapability =
  | "knowledge.read"
  | "knowledge.manage"
  | "web.research"
  | "organization.read"
  | "organization.manage"
  | "organization.delete"
  | "company.edit"
  | "team.manage"
  | "member.read"
  | "member.invite"
  | "member.remove"
  | "member.role.assign"
  | "ownership.transfer"
  | "activity.read"
  | "notifications.read"
  | "notifications.manage"
  | "profile.self.manage"
  | "security.manage"
  | "billing.manage"
  | "reports.read"
  | "reports.generate"
  | "ceo_memory.read"
  | "ceo_memory.manage"
  | "crm.read"
  | "crm.write"
  | "sales.read"
  | "sales.write"
  | "sales.prepare"
  | "marketing.read"
  | "marketing.prepare"
  | "marketing.publish"
  | "agent.collaborate"
  | "integration.email.read"
  | "integration.email.send"
  | "integration.calendar.read"
  | "integration.calendar.write"
  | "ai.media.generate";

const ALL_ROLES: readonly RoleKey[] = ["OWNER", "ADMIN", "MEMBER", "VIEWER"];
const OWNER_ADMIN: readonly RoleKey[] = ["OWNER", "ADMIN"];
const OWNER_ADMIN_MEMBER: readonly RoleKey[] = ["OWNER", "ADMIN", "MEMBER"];
const OWNER_ONLY: readonly RoleKey[] = ["OWNER"];

export const CAPABILITY_ROLE_GRANTS: Readonly<
  Record<AssistantCapability, readonly RoleKey[]>
> = {
  "knowledge.read": ALL_ROLES,
  "knowledge.manage": OWNER_ADMIN,
  "web.research": ALL_ROLES,
  "organization.read": ALL_ROLES,
  "organization.manage": OWNER_ADMIN,
  "organization.delete": OWNER_ONLY,
  "company.edit": OWNER_ADMIN_MEMBER,
  "team.manage": OWNER_ADMIN,
  "member.read": ALL_ROLES,
  "member.invite": OWNER_ADMIN,
  "member.remove": OWNER_ADMIN,
  "member.role.assign": OWNER_ADMIN,
  "ownership.transfer": OWNER_ONLY,
  "activity.read": ALL_ROLES,
  "notifications.read": ALL_ROLES,
  "notifications.manage": OWNER_ADMIN,
  "profile.self.manage": ALL_ROLES,
  "security.manage": OWNER_ADMIN,
  "billing.manage": OWNER_ONLY,
  "reports.read": ALL_ROLES,
  "reports.generate": OWNER_ADMIN,
  "ceo_memory.read": ALL_ROLES,
  "ceo_memory.manage": OWNER_ADMIN,
  "crm.read": ALL_ROLES,
  "crm.write": OWNER_ADMIN_MEMBER,
  "sales.read": ALL_ROLES,
  "sales.write": OWNER_ADMIN_MEMBER,
  "sales.prepare": OWNER_ADMIN_MEMBER,
  "marketing.read": ALL_ROLES,
  "marketing.prepare": OWNER_ADMIN_MEMBER,
  "marketing.publish": OWNER_ADMIN,
  "agent.collaborate": OWNER_ADMIN_MEMBER,
  "integration.email.read": OWNER_ADMIN,
  "integration.email.send": OWNER_ADMIN,
  "integration.calendar.read": OWNER_ADMIN,
  "integration.calendar.write": OWNER_ADMIN,
  "ai.media.generate": OWNER_ADMIN,
};

/** Explicit mapping for all 90 first-party assistant tools in tools.ts. */
export const TOOL_CAPABILITIES: Readonly<Record<string, AssistantCapability>> = {
  search_knowledge_base: "knowledge.read",
  list_documents: "knowledge.read",
  search_web: "web.research",
  get_organization_settings: "organization.read",
  update_organization_name: "organization.manage",
  get_members: "member.read",
  invite_member: "member.invite",
  change_member_role: "member.role.assign",
  initiate_ownership_transfer: "ownership.transfer",
  get_activity_logs: "activity.read",
  get_notifications: "notifications.read",
  update_notification_settings: "notifications.manage",
  update_profile: "profile.self.manage",
  update_security_settings: "security.manage",
  list_executive_reports: "reports.read",
  get_executive_report: "reports.read",
  generate_executive_report: "reports.generate",
  generate_strategic_plan: "reports.generate",
  generate_risk_analysis: "reports.generate",
  generate_marketing_report: "reports.generate",
  list_ceo_memories: "ceo_memory.read",
  remember_ceo_insight: "ceo_memory.manage",
  create_knowledge_document: "knowledge.manage",
  create_document_draft: "knowledge.manage",
  update_document_content: "knowledge.manage",
  delete_knowledge_document: "knowledge.manage",
  get_sales_pipeline_summary: "sales.read",
  get_pipeline_stages: "sales.read",
  list_deals: "sales.read",
  get_deal: "sales.read",
  list_sales_tasks: "sales.read",
  list_follow_ups: "sales.read",
  list_communication_logs: "sales.read",
  summarize_conversation: "sales.read",
  predict_conversion: "sales.read",
  analyze_lost_deals: "sales.read",
  find_reactivation_candidates: "sales.read",
  list_crm_companies: "crm.read",
  list_contacts: "crm.read",
  list_leads: "crm.read",
  get_lead: "crm.read",
  create_crm_company: "crm.write",
  update_crm_company: "crm.write",
  create_contact: "crm.write",
  create_lead: "crm.write",
  update_lead: "crm.write",
  delete_lead: "crm.write",
  convert_lead_to_deal: "sales.write",
  create_deal: "sales.write",
  update_deal: "sales.write",
  create_sales_task: "sales.write",
  update_sales_task_status: "sales.write",
  create_follow_up: "sales.write",
  complete_follow_up: "sales.write",
  log_communication: "sales.write",
  qualify_lead: "sales.prepare",
  recommend_next_action: "sales.prepare",
  draft_outreach_message: "sales.prepare",
  draft_followup_message: "sales.prepare",
  generate_quotation: "sales.prepare",
  generate_proposal: "sales.prepare",
  send_agent_message: "agent.collaborate",
  list_agent_messages: "agent.collaborate",
  get_marketing_profile: "marketing.read",
  list_campaigns: "marketing.read",
  get_campaign: "marketing.read",
  list_content_items: "marketing.read",
  get_content_item: "marketing.read",
  list_competitors: "marketing.read",
  analyze_competitor: "marketing.read",
  analyze_marketing_performance: "marketing.read",
  update_marketing_profile: "marketing.prepare",
  create_campaign: "marketing.prepare",
  update_campaign: "marketing.prepare",
  update_campaign_metrics: "marketing.prepare",
  create_content_item: "marketing.prepare",
  update_content_item: "marketing.prepare",
  create_competitor: "marketing.prepare",
  update_competitor: "marketing.prepare",
  generate_marketing_strategy: "marketing.prepare",
  generate_campaign_plan: "marketing.prepare",
  generate_content_strategy: "marketing.prepare",
  draft_content: "marketing.prepare",
  publish_content: "marketing.publish",
  generate_image: "ai.media.generate",
  edit_image: "ai.media.generate",
  list_emails: "integration.email.read",
  send_email: "integration.email.send",
  list_calendar_events: "integration.calendar.read",
  create_calendar_event: "integration.calendar.write",
};

const KNOWN_ROLES: readonly string[] = ["OWNER", "ADMIN", "MEMBER", "VIEWER"];

export function getToolCapability(toolName: string): AssistantCapability | undefined {
  return Object.hasOwn(TOOL_CAPABILITIES, toolName)
    ? TOOL_CAPABILITIES[toolName]
    : undefined;
}

export function isCapabilityGranted(
  capability: AssistantCapability,
  role: unknown
): role is RoleKey {
  return (
    typeof role === "string" &&
    KNOWN_ROLES.includes(role) &&
    CAPABILITY_ROLE_GRANTS[capability].includes(role as RoleKey)
  );
}


/**
 * Existing Prisma permission keys that are now backed by the same role grants.
 * Unmapped permission keys continue to use the database-defined custom RBAC
 * grants until those capabilities receive an approved product policy.
 */
export const RBAC_PERMISSION_CAPABILITIES: Readonly<
  Record<string, AssistantCapability>
> = {
  "organization.manage": "organization.manage",
  "organization.delete": "organization.delete",
  "company.edit": "company.edit",
  "team.manage": "team.manage",
  "member.invite": "member.invite",
  "member.remove": "member.remove",
  "role.assign": "member.role.assign",
  "activity.view": "activity.read",
  "notifications.manage": "notifications.manage",
  "billing.manage": "billing.manage",
};

export function getPermissionCapability(
  permissionKey: string
): AssistantCapability | undefined {
  return Object.hasOwn(RBAC_PERMISSION_CAPABILITIES, permissionKey)
    ? RBAC_PERMISSION_CAPABILITIES[permissionKey]
    : undefined;
}

export function isPermissionGrantedByCapability(
  permissionKey: string,
  role: unknown
): boolean | undefined {
  const capability = getPermissionCapability(permissionKey);
  return capability === undefined ? undefined : isCapabilityGranted(capability, role);
}


/** Return required permission keys absent from the global permission catalog. */
export function findMissingPermissionKeys(
  requiredKeys: readonly string[],
  availableKeys: Iterable<string>
): string[] {
  const available = new Set(availableKeys);
  return [...new Set(requiredKeys)].filter((key) => !available.has(key));
}
