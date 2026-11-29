/**
 * Pure domain rules for the CompanyOS task lifecycle.
 *
 * This module deliberately has no database or queue dependencies. It can be
 * tested and reviewed while the Supabase/Prisma migration history is being
 * reconciled. Persisted task transitions must call these rules server-side.
 */

export const TASK_STATUSES = [
  "DRAFT",
  "QUEUED",
  "ASSIGNED",
  "RUNNING",
  "AWAITING_APPROVAL",
  "BLOCKED",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];

export type CompletionProof =
  | "PERSISTED_EXECUTION_RESULT"
  | "RECORDED_HUMAN_CONFIRMATION";

export interface TaskTransitionInput {
  from: TaskStatus;
  to: TaskStatus;
  /** Required when a task is blocked. */
  blockedReason?: string | null;
  /** At least one is required when a task fails. */
  failureCode?: string | null;
  failureMessage?: string | null;
  /** Required before moving a failed/running task back to the queue. */
  retryable?: boolean;
  /** Required before a task can be marked completed. */
  completionProof?: CompletionProof | null;
}

export type TaskTransitionDecision =
  | { allowed: true }
  | { allowed: false; reason: string };

const TRANSITIONS: Record<TaskStatus, readonly TaskStatus[]> = {
  DRAFT: ["QUEUED", "CANCELLED"],
  QUEUED: ["ASSIGNED", "AWAITING_APPROVAL", "BLOCKED", "CANCELLED"],
  ASSIGNED: ["QUEUED", "RUNNING", "AWAITING_APPROVAL", "BLOCKED", "COMPLETED", "CANCELLED"],
  RUNNING: ["QUEUED", "AWAITING_APPROVAL", "BLOCKED", "COMPLETED", "FAILED", "CANCELLED"],
  AWAITING_APPROVAL: ["QUEUED", "ASSIGNED", "BLOCKED", "CANCELLED"],
  BLOCKED: ["QUEUED", "ASSIGNED", "FAILED", "CANCELLED"],
  COMPLETED: [],
  FAILED: ["QUEUED", "CANCELLED"],
  CANCELLED: [],
};

/**
 * Validate a proposed transition. This function does not persist anything and
 * must be invoked by trusted server-side code, never treated as authorization.
 */
export function validateTaskTransition(
  input: TaskTransitionInput
): TaskTransitionDecision {
  const { from, to } = input;

  if (!TASK_STATUSES.includes(from) || !TASK_STATUSES.includes(to)) {
    return { allowed: false, reason: "Unknown task status." };
  }

  if (from === to) {
    return { allowed: false, reason: "Task is already in this status." };
  }

  if (!TRANSITIONS[from].includes(to)) {
    return {
      allowed: false,
      reason: `Transition from ${from} to ${to} is not allowed.`,
    };
  }

  if (\n    to === "COMPLETED" &&\n    input.completionProof !== "PERSISTED_EXECUTION_RESULT" &&\n    input.completionProof !== "RECORDED_HUMAN_CONFIRMATION"\n  ) {
    return {
      allowed: false,
      reason: "Completion requires a persisted execution result or recorded human confirmation.",
    };
  }

  if (to === "BLOCKED" && !input.blockedReason?.trim()) {
    return {
      allowed: false,
      reason: "A blocked task must include a reason.",
    };
  }

  if (
    to === "FAILED" &&
    !input.failureCode?.trim() &&
    !input.failureMessage?.trim()
  ) {
    return {
      allowed: false,
      reason: "A failed task must include a failure code or message.",
    };
  }

  if (
    to === "QUEUED" &&
    (from === "RUNNING" || from === "FAILED") &&
    input.retryable !== true
  ) {
    return {
      allowed: false,
      reason: "Returning an active or failed task to the queue requires an explicit retryable decision.",
    };
  }

  return { allowed: true };
}
