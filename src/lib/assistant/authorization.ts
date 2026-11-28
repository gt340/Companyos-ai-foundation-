import type { RoleKey } from "@prisma/client";

const OWNER_ADMIN_ONLY = new Set([
  "generate_image",
  "edit_image",
  "invite_member",
  "change_member_role",
  "initiate_ownership_transfer",
  "update_organization_name",
  "update_security_settings",
  "update_notification_settings",
  "create_knowledge_document",
  "create_document_draft",
  "update_document_content",
  "delete_knowledge_document",
  "generate_executive_report",
  "generate_strategic_plan",
  "generate_risk_analysis",
  "remember_ceo_insight",
  "generate_marketing_report",
  "publish_content",
  "send_email",
  "create_calendar_event",
]);

// Members may manage ordinary CRM, sales work, campaign preparation and
// internal operational records. External publication, organization controls,
// knowledge-base administration and personal Google actions remain restricted.
const MEMBER_MUTATIONS = new Set([
  "update_profile",
  "create_crm_company",
  "update_crm_company",
  "create_contact",
  "create_lead",
  "update_lead",
  "convert_lead_to_deal",
  "create_deal",
  "update_deal",
  "create_sales_task",
  "update_sales_task_status",
  "create_follow_up",
  "complete_follow_up",
  "log_communication",
  "delete_lead",
  "generate_quotation",
  "generate_proposal",
  "send_agent_message",
  "update_marketing_profile",
  "create_campaign",
  "update_campaign",
  "update_campaign_metrics",
  "create_content_item",
  "update_content_item",
  "create_competitor",
  "update_competitor",
]);

const KNOWN_ROLES: readonly RoleKey[] = ["OWNER", "ADMIN", "MEMBER", "VIEWER"];

export function assertAssistantToolRole(
  toolName: string,
  role: unknown,
  mutating: boolean
): void {
  if (typeof role !== "string" || !KNOWN_ROLES.includes(role as RoleKey)) {
    throw new Error("You don't have permission to perform this action. Your organization role is unknown.");
  }

  // Ownership transfer is deliberately stricter than ordinary administration.
  if (toolName === "initiate_ownership_transfer" && role !== "OWNER") {
    throw new Error("You don\'t have permission to perform this action. Only the Owner can transfer ownership.");
  }

  if (!mutating) {
    if (OWNER_ADMIN_ONLY.has(toolName) && role !== "OWNER" && role !== "ADMIN") {
      throw new Error("You don't have permission to perform this action. Only the Owner or Admins can do this.");
    }
    return;
  }

  if (role === "OWNER" || role === "ADMIN") return;
  // Profile edits are scoped to the authenticated user, so even a Viewer may
  // maintain their own profile without gaining access to company records.
  if (toolName === "update_profile" && role === "VIEWER") return;
  if (role === "MEMBER" && MEMBER_MUTATIONS.has(toolName)) return;

  throw new Error("You don't have permission to perform this action. Your role does not allow this operation.");
}
