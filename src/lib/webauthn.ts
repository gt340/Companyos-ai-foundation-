/**
 * Resolve the canonical WebAuthn relying-party configuration from deployment
 * configuration, never from the incoming Host header.
 */
export function getWebAuthnConfig() {
  const configuredUrl = process.env.NEXT_PUBLIC_APP_URL;

  if (!configuredUrl) {
    throw new Error("NEXT_PUBLIC_APP_URL is required for WebAuthn");
  }

  let appUrl: URL;
  try {
    appUrl = new URL(configuredUrl);
  } catch {
    throw new Error("NEXT_PUBLIC_APP_URL must be a valid absolute URL");
  }

  const isLocalhost = appUrl.hostname === "localhost" || appUrl.hostname === "127.0.0.1";
  if (appUrl.protocol !== "https:" && !(isLocalhost && appUrl.protocol === "http:")) {
    throw new Error("WebAuthn requires HTTPS outside localhost");
  }

  if (appUrl.username || appUrl.password) {
    throw new Error("NEXT_PUBLIC_APP_URL must not contain credentials");
  }

  return {
    expectedOrigin: appUrl.origin,
    rpID: appUrl.hostname,
  };
}
