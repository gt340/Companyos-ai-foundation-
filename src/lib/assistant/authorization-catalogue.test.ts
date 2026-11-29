import { describe, expect, it } from "vitest";
import { ASSISTANT_TOOLS } from "./tools";
import { assertAssistantToolRole } from "./authorization";
import {
  assertIntegrationRole,
  INTEGRATION_TOOL_MIN_ROLES,
} from "../integrations/role-gating";

// Characterization test: this records the existing authorization behavior
// without changing or approving the proposed future capability policy.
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

const isAllowed = (toolName: string, role: string, mutating: boolean) =>
  expect(() => assertAssistantToolRole(toolName, role, mutating)).not.toThrow();

const isDenied = (toolName: string, role: string, mutating: boolean) =>
  expect(() => assertAssistantToolRole(toolName, role, mutating)).toThrow(
    /You don't have permission/
  );

describe("assistant tool authorization catalogue contract", () => {
  it("has unique tool names and an explicit boolean mutation classification", () => {
    const names = ASSISTANT_TOOLS.map((tool) => tool.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBeGreaterThan(0);

    for (const tool of ASSISTANT_TOOLS) {
      expect(typeof tool.name).toBe("string");
      expect(tool.name.length).toBeGreaterThan(0);
      expect(typeof tool.mutating).toBe("boolean");
    }
  });

  it("characterizes current access for every registered tool and role", () => {
    for (const tool of ASSISTANT_TOOLS) {
      isAllowed(tool.name, "OWNER", tool.mutating);
      isAllowed(tool.name, "ADMIN", tool.mutating);

      if (!tool.mutating || MEMBER_MUTATIONS.has(tool.name)) {
        isAllowed(tool.name, "MEMBER", tool.mutating);
      } else {
        isDenied(tool.name, "MEMBER", tool.mutating);
      }

      if (!tool.mutating || tool.name === "update_profile") {
        isAllowed(tool.name, "VIEWER", tool.mutating);
      } else {
        isDenied(tool.name, "VIEWER", tool.mutating);
      }
    }
  });

  it("enforces the additional integration-specific minimum-role gates", () => {
    for (const [toolName, allowedRoles] of Object.entries(INTEGRATION_TOOL_MIN_ROLES)) {
      for (const role of ["OWNER", "ADMIN", "MEMBER", "VIEWER"]) {
        if (allowedRoles.includes(role as "OWNER" | "ADMIN" | "MEMBER" | "VIEWER")) {
          expect(() => assertIntegrationRole(toolName, { role })).not.toThrow();
        } else {
          expect(() => assertIntegrationRole(toolName, { role })).toThrow(
            /You don't have permission/
          );
        }
      }
    }
  });

  it("keeps ownership transfer exclusive to the actual OWNER", () => {
    for (const role of ["ADMIN", "MEMBER", "VIEWER"]) {
      isDenied("initiate_ownership_transfer", role, true);
    }
    isAllowed("initiate_ownership_transfer", "OWNER", true);
  });

  it("fails closed for malformed or unknown roles across the full catalogue", () => {
    for (const tool of ASSISTANT_TOOLS) {
      for (const role of [undefined, null, "", "owner", "SUPERADMIN", 1, {}, []]) {
        expect(() =>
          assertAssistantToolRole(tool.name, role, tool.mutating)
        ).toThrow(/You don't have permission/);
      }
    }
  });
});
