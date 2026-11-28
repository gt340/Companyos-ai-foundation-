import { describe, expect, it } from "vitest";
import { isProtectedPath } from "./middleware";

describe("isProtectedPath", () => {
  it.each([
    "/dashboard",
    "/settings",
    "/profile",
    "/onboarding",
    "/billing",
    "/notifications",
    "/activity-logs",
    "/assistant",
    "/executive",
    "/integrations",
    "/knowledge",
    "/knowledge/search",
    "/marketing",
    "/sales",
    "/transfer-ownership/example-token",
  ])("protects dashboard route %s", (pathname) => {
    expect(isProtectedPath(pathname)).toBe(true);
  });

  it.each([
    "/",
    "/login",
    "/register",
    "/forgot-password",
    "/mfa-challenge",
    "/salesforce",
    "/knowledgebase",
  ])("does not classify public or unrelated route %s as protected", (pathname) => {
    expect(isProtectedPath(pathname)).toBe(false);
  });
});
