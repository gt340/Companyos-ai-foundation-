import { describe, expect, it } from "vitest";
import type { RoleKey } from "@prisma/client";
import { ASSISTANT_TOOLS } from "./tools";
import { assertAssistantToolRole } from "./authorization";
import {
  CAPABILITY_ROLE_GRANTS,
  TOOL_CAPABILITIES,
  isPermissionGrantedByCapability,
  RBAC_PERMISSION_CAPABILITIES,
  findMissingPermissionKeys,
} from "../capability-policy";
import {
  assertIntegrationRole,
  INTEGRATION_TOOL_MIN_ROLES,
} from "../integrations/role-gating";

const ROLES = ["OWNER", "ADMIN", "MEMBER", "VIEWER"] as const;

describe("approved assistant capability policy", () => {
  it("maps every first-party tool in the approved 90-tool catalogue exactly once", () => {
    const mappedNames = Object.keys(TOOL_CAPABILITIES);
    expect(mappedNames).toHaveLength(90);
    expect(new Set(mappedNames).size).toBe(mappedNames.length);

    const registeredNames = ASSISTANT_TOOLS.map((tool) => tool.name);
    expect(new Set(registeredNames).size).toBe(registeredNames.length);

    for (const tool of ASSISTANT_TOOLS) {
      expect(Object.hasOwn(tool, "capability")).toBe(true);
      if (Object.hasOwn(TOOL_CAPABILITIES, tool.name)) {
        expect(tool.capability).toBe(TOOL_CAPABILITIES[tool.name]);
      } else {
        expect(tool.capability).toBeNull();
      }
    }

    for (const name of mappedNames) {
      expect(registeredNames).toContain(name);
    }
  });

  it("enforces the approved capability grants across every mapped tool and role", () => {
    for (const [toolName, capability] of Object.entries(TOOL_CAPABILITIES)) {
      for (const role of ROLES) {
        const granted = CAPABILITY_ROLE_GRANTS[capability].includes(role as RoleKey);
        const assertion = () =>
          assertAssistantToolRole(toolName, role, true);
        if (granted) {
          expect(assertion).not.toThrow();
        } else {
          expect(assertion).toThrow(/You don't have permission/);
        }
      }
    }
  });

  it("fails closed for registered integration tools that are not covered by the approved matrix", () => {
    const unmapped = ASSISTANT_TOOLS
      .map((tool) => tool.name)
      .filter((name) => !Object.hasOwn(TOOL_CAPABILITIES, name));

    expect(unmapped).toHaveLength(29);
    for (const toolName of unmapped) {
      for (const role of ROLES) {
        expect(() => assertAssistantToolRole(toolName, role, false)).toThrow(
          /no approved capability mapping/
        );
      }
    }
  });

  it("reuses shared grants for every existing system RBAC permission", () => {
    const expected: Record<string, readonly string[]> = {
      "organization.manage": ["OWNER", "ADMIN"],
      "organization.delete": ["OWNER"],
      "company.edit": ["OWNER", "ADMIN", "MEMBER"],
      "team.manage": ["OWNER", "ADMIN"],
      "member.invite": ["OWNER", "ADMIN"],
      "member.remove": ["OWNER", "ADMIN"],
      "role.assign": ["OWNER", "ADMIN"],
      "billing.manage": ["OWNER"],
      "activity.view": ["OWNER", "ADMIN", "MEMBER", "VIEWER"],
      "notifications.manage": ["OWNER", "ADMIN"],
    };

    expect(Object.keys(RBAC_PERMISSION_CAPABILITIES).sort()).toEqual(
      Object.keys(expected).sort()
    );

    for (const [permission, allowedRoles] of Object.entries(expected)) {
      for (const role of ROLES) {
        expect(isPermissionGrantedByCapability(permission, role)).toBe(
          allowedRoles.includes(role)
        );
      }
    }

    expect(isPermissionGrantedByCapability("not.a.permission", "OWNER")).toBeUndefined();
  });

  it("detects missing RBAC catalog entries without silently dropping grants", () => {
    expect(
      findMissingPermissionKeys(
        ["organization.manage", "member.invite", "role.assign"],
        ["organization.manage", "role.assign"]
      )
    ).toEqual(["member.invite"]);
    expect(
      findMissingPermissionKeys(["activity.view", "activity.view"], ["activity.view"])
    ).toEqual([]);
  });

  it("keeps the integration-specific Owner/Admin gates fail-closed", () => {
    for (const [toolName, allowedRoles] of Object.entries(INTEGRATION_TOOL_MIN_ROLES)) {
      for (const role of ROLES) {
        const assertion = () => assertIntegrationRole(toolName, { role });
        if (allowedRoles.includes(role as RoleKey)) {
          expect(assertion).not.toThrow();
        } else {
          expect(assertion).toThrow(/You don't have permission/);
        }
      }
    }
  });

  it("keeps ownership transfer exclusive to the actual OWNER", () => {
    for (const role of ["ADMIN", "MEMBER", "VIEWER"]) {
      expect(() =>
        assertAssistantToolRole("initiate_ownership_transfer", role, true)
      ).toThrow(/Only the Owner can transfer ownership/);
    }
    expect(() =>
      assertAssistantToolRole("initiate_ownership_transfer", "OWNER", true)
    ).not.toThrow();
  });

  it("does not treat inherited object properties as approved tool names", () => {
    for (const toolName of ["__proto__", "constructor", "toString"]) {
      expect(() =>
        assertAssistantToolRole(toolName, "OWNER", false)
      ).toThrow(/no approved capability mapping/);
    }
  });

  it("fails closed for malformed and unknown roles", () => {
    for (const toolName of Object.keys(TOOL_CAPABILITIES)) {
      for (const role of [undefined, null, "", "owner", "SUPERADMIN", 1, {}, []]) {
        expect(() =>
          assertAssistantToolRole(toolName, role, false)
        ).toThrow(/You don't have permission/);
      }
    }
  });
});
