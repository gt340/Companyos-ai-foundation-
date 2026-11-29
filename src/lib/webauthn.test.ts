import { afterEach, describe, expect, it, vi } from "vitest";
import { getWebAuthnConfig } from "./webauthn";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getWebAuthnConfig", () => {
  it("uses the configured production origin and relying-party hostname", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://company.example");
    expect(getWebAuthnConfig()).toEqual({
      expectedOrigin: "https://company.example",
      rpID: "company.example",
    });
  });

  it("allows HTTP only for localhost development", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
    expect(getWebAuthnConfig()).toEqual({
      expectedOrigin: "http://localhost:3000",
      rpID: "localhost",
    });
  });

  it("rejects missing or malformed configuration", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    expect(() => getWebAuthnConfig()).toThrow("NEXT_PUBLIC_APP_URL is required");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "not-a-url");
    expect(() => getWebAuthnConfig()).toThrow("valid absolute URL");
  });

  it("rejects non-HTTPS public origins", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://company.example");
    expect(() => getWebAuthnConfig()).toThrow("requires HTTPS");
  });

  it("rejects credentials embedded in the configured URL", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://user:secret@company.example");
    expect(() => getWebAuthnConfig()).toThrow("must not contain credentials");
  });
});
