import { describe, expect, it } from "vitest";
import { assertAssistantToolRole } from "./authorization";

const allowed = (tool: string, role: string, mutating = true) =>
  expect(() => assertAssistantToolRole(tool, role, mutating)).not.toThrow();
const denied = (tool: string, role: unknown, mutating = true) =>
  expect(() => assertAssistantToolRole(tool, role, mutating)).toThrow(/You don't have permission/);

describe("assistant tool role policy", () => {
  it("allows owners and admins to perform mutations", () => {
    for (const role of ["OWNER", "ADMIN"]) {
      allowed("delete_knowledge_document", role);
      allowed("send_email", role);
      allowed("publish_content", role);
    }
  });

  it("allows members to manage ordinary CRM and sales operations", () => {
    for (const tool of [
      "create_crm_company", "update_crm_company", "create_contact",
      "create_lead", "update_lead", "convert_lead_to_deal",
      "create_deal", "update_deal", "create_sales_task",
      "update_sales_task_status", "create_follow_up", "complete_follow_up",
      "log_communication", "delete_lead", "generate_quotation",
      "generate_proposal", "send_agent_message",
    ]) allowed(tool, "MEMBER");
  });

  it("allows members to prepare campaigns and content but not publish", () => {
    for (const tool of [
      "update_marketing_profile", "create_campaign", "update_campaign",
      "update_campaign_metrics", "create_content_item", "update_content_item",
      "create_competitor", "update_competitor",
    ]) allowed(tool, "MEMBER");
    denied("publish_content", "MEMBER");
  });

  it("allows users to update their own profile but reserves organization controls", () => {
    allowed("update_profile", "MEMBER");
    allowed("update_profile", "VIEWER");
    denied("update_organization_name", "MEMBER");
    denied("update_security_settings", "MEMBER");
    denied("invite_member", "MEMBER");
    denied("initiate_ownership_transfer", "ADMIN");
  });

  it("keeps viewers read-only", () => {
    allowed("get_sales_pipeline_summary", "VIEWER", false);
    allowed("list_documents", "VIEWER", false);
    for (const tool of ["create_lead", "create_campaign", "send_agent_message", "update_profile"]) {
      denied(tool, "VIEWER");
    }
  });

  it("fails closed for unknown or malformed roles, including read paths", () => {
    for (const role of [undefined, null, "", "owner", "SUPERADMIN", 1, {}, []]) {
      denied("get_sales_pipeline_summary", role, false);
      denied("create_lead", role, true);
    }
  });

  it("reserves personal external actions and knowledge-base administration for owner/admin", () => {
    for (const tool of [
      "send_email", "create_calendar_event", "create_knowledge_document",
      "create_document_draft", "update_document_content",
      "delete_knowledge_document", "generate_executive_report",
      "generate_marketing_report", "remember_ceo_insight",
    ]) denied(tool, "MEMBER");
  });
});
