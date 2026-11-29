import { describe, expect, it } from "vitest";
import { validateTaskTransition } from "./lifecycle";

describe("CompanyOS task lifecycle", () => {
  it("allows the normal assignment and execution path", () => {
    expect(validateTaskTransition({ from: "DRAFT", to: "QUEUED" })).toEqual({ allowed: true });
    expect(validateTaskTransition({ from: "QUEUED", to: "ASSIGNED" })).toEqual({ allowed: true });
    expect(validateTaskTransition({ from: "ASSIGNED", to: "RUNNING" })).toEqual({ allowed: true });
  });

  it("does not allow workers to skip assignment or execute drafts", () => {
    expect(validateTaskTransition({ from: "QUEUED", to: "RUNNING" }).allowed).toBe(false);
    expect(validateTaskTransition({ from: "DRAFT", to: "RUNNING" }).allowed).toBe(false);
  });

  it("requires proof before marking work completed", () => {
    expect(validateTaskTransition({ from: "RUNNING", to: "COMPLETED" })).toMatchObject({
      allowed: false,
      reason: expect.stringContaining("requires"),
    });
    expect(
      validateTaskTransition({
        from: "RUNNING",
        to: "COMPLETED",
        completionProof: "PERSISTED_EXECUTION_RESULT",
      })
    ).toEqual({ allowed: true });
    expect(
      validateTaskTransition({
        from: "RUNNING",
        to: "COMPLETED",
        completionProof: "RECORDED_HUMAN_CONFIRMATION",
      })
    ).toEqual({ allowed: true });
  });

  it("allows a responsible human to complete assigned work only with recorded confirmation", () => {
    expect(validateTaskTransition({ from: "ASSIGNED", to: "COMPLETED" }).allowed).toBe(false);
    expect(
      validateTaskTransition({
        from: "ASSIGNED",
        to: "COMPLETED",
        completionProof: "RECORDED_HUMAN_CONFIRMATION",
      })
    ).toEqual({ allowed: true });
  });

  it("requires a reason when work becomes blocked", () => {
    expect(validateTaskTransition({ from: "ASSIGNED", to: "BLOCKED" }).allowed).toBe(false);
    expect(
      validateTaskTransition({
        from: "ASSIGNED",
        to: "BLOCKED",
        blockedReason: "Waiting for founder approval",
      })
    ).toEqual({ allowed: true });
  });

  it("requires failure details before marking a task failed", () => {
    expect(validateTaskTransition({ from: "RUNNING", to: "FAILED" }).allowed).toBe(false);
    expect(
      validateTaskTransition({
        from: "RUNNING",
        to: "FAILED",
        failureCode: "PROVIDER_TIMEOUT",
      })
    ).toEqual({ allowed: true });
  });

  it("requires an explicit retryable decision before requeueing", () => {
    expect(validateTaskTransition({ from: "FAILED", to: "QUEUED" }).allowed).toBe(false);
    expect(
      validateTaskTransition({ from: "FAILED", to: "QUEUED", retryable: true })
    ).toEqual({ allowed: true });
    expect(
      validateTaskTransition({ from: "RUNNING", to: "QUEUED", retryable: true })
    ).toEqual({ allowed: true });
  });

  it("keeps completed and cancelled tasks terminal", () => {
    expect(
      validateTaskTransition({
        from: "COMPLETED",
        to: "QUEUED",
        retryable: true,
      }).allowed
    ).toBe(false);
    expect(validateTaskTransition({ from: "CANCELLED", to: "QUEUED" }).allowed).toBe(false);
  });

  it("allows approval outcomes to resume or cancel work", () => {
    expect(validateTaskTransition({ from: "AWAITING_APPROVAL", to: "QUEUED" })).toEqual({
      allowed: true,
    });
    expect(validateTaskTransition({ from: "AWAITING_APPROVAL", to: "CANCELLED" })).toEqual({
      allowed: true,
    });
  });

  it("rejects same-state transitions", () => {
    expect(validateTaskTransition({ from: "QUEUED", to: "QUEUED" })).toMatchObject({
      allowed: false,
      reason: expect.stringContaining("already"),
    });
  });
});
