import type { RoleKey } from "@prisma/client";
import {
  getToolCapability,
  isCapabilityGranted,
  type AssistantCapability,
} from "../capability-policy";

/**
 * Runtime authorization boundary for every assistant tool.
 *
 * The mutating flag is intentionally not used as an authorization shortcut:
 * whether an operation writes data is separate from which capability it needs.
 */
export function assertAssistantToolRole(
  toolName: string,
  role: unknown,
  _mutating: boolean,
  capabilityOverride?: AssistantCapability | null
): void {
  if (
    typeof role !== "string" ||
    !(["OWNER", "ADMIN", "MEMBER", "VIEWER"] as readonly string[]).includes(role)
  ) {
    throw new Error(
      "You don't have permission to perform this action. Your organization role is unknown."
    );
  }

  const capability =
    capabilityOverride === undefined
      ? getToolCapability(toolName)
      : capabilityOverride;
  if (!capability) {
    throw new Error(
      `You don't have permission to perform this action. Tool "${toolName}" has no approved capability mapping.`
    );
  }

  if (!isCapabilityGranted(capability, role as RoleKey)) {
    if (capability === "ownership.transfer") {
      throw new Error(
        "You don't have permission to perform this action. Only the Owner can transfer ownership."
      );
    }
    throw new Error(
      `You don't have permission to perform this action. Your role does not grant "${capability}".`
    );
  }
}
