import { isCapabilityGranted } from "../assistant/capability-policy";

/** Shared capability check for organization knowledge-base administration. */
export function canManageKnowledgeBase(role: unknown): boolean {
  return isCapabilityGranted("knowledge.manage", role);
}
