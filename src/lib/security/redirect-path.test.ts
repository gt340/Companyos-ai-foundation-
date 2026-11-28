import { describe, expect, it } from "vitest";
import { safeRedirectPath } from "./redirect-path";

describe("safeRedirectPath", () => {
  it("preserves local absolute paths, query strings, and fragments", () => {
    expect(safeRedirectPath("/dashboard")).toBe("/dashboard");
    expect(safeRedirectPath("/invitations/abc?token=123#accept")).toBe("/invitations/abc?token=123#accept");
  });

  it("rejects external, protocol-relative, malformed, and whitespace-padded destinations", () => {
    for (const candidate of [
      "https://evil.example",
      "//evil.example/path",
      "/\\\\evil.example",
      "/\\evil.example",
      "dashboard",
      " /dashboard",
      "/dashboard\nLocation: https://evil.example",
    ]) {
      expect(safeRedirectPath(candidate)).toBe("/dashboard");
    }
    expect(safeRedirectPath(null)).toBe("/dashboard");
  });

  it("supports an explicit internal fallback", () => {
    expect(safeRedirectPath("https://evil.example", "/onboarding")).toBe("/onboarding");
  });
});
