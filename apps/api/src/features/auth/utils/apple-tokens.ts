import { importPKCS8, SignJWT } from "jose";
import { env } from "../../../config/env.ts";
import { logger } from "../../../lib/logger.ts";
import { APPLE_ISSUER } from "./oauth-tokens.ts";

const APPLE_TOKEN_URL = "https://appleid.apple.com/auth/token";
const APPLE_REVOKE_URL = "https://appleid.apple.com/auth/revoke";
const REQUEST_TIMEOUT_MS = 10_000;
const CLIENT_SECRET_TTL_SECONDS = 5 * 60;

let signingKey: Promise<CryptoKey> | null = null;

function appleClientId(): string | null {
  return env.APPLE_CLIENT_IDS[0] ?? null;
}

function isConfigured(): boolean {
  return Boolean(
    env.APPLE_TEAM_ID &&
    env.APPLE_KEY_ID &&
    env.APPLE_PRIVATE_KEY &&
    appleClientId(),
  );
}

export async function appleClientSecret(): Promise<string> {
  const clientId = appleClientId();
  if (!clientId) throw new Error("APPLE_CLIENT_IDS is empty");
  signingKey ??= importPKCS8(env.APPLE_PRIVATE_KEY, "ES256");
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: env.APPLE_KEY_ID })
    .setIssuer(env.APPLE_TEAM_ID)
    .setSubject(clientId)
    .setAudience(APPLE_ISSUER)
    .setIssuedAt(now)
    .setExpirationTime(now + CLIENT_SECRET_TTL_SECONDS)
    .sign(await signingKey);
}

async function postForm(
  url: string,
  fields: Record<string, string>,
): Promise<Response> {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

export async function exchangeAppleCode(code: string): Promise<string | null> {
  if (!isConfigured()) {
    logger.warn("Apple keys are not configured: authorization code ignored");
    return null;
  }
  try {
    const response = await postForm(APPLE_TOKEN_URL, {
      client_id: appleClientId() ?? "",
      client_secret: await appleClientSecret(),
      code,
      grant_type: "authorization_code",
    });
    if (!response.ok) {
      logger.error(
        { status: response.status },
        "Apple authorization code exchange failed",
      );
      return null;
    }
    const body: unknown = await response.json();
    const refreshToken =
      typeof body === "object" && body !== null && "refresh_token" in body
        ? body.refresh_token
        : null;
    return typeof refreshToken === "string" && refreshToken !== ""
      ? refreshToken
      : null;
  } catch (err) {
    logger.error({ err }, "Apple authorization code exchange failed");
    return null;
  }
}

export async function revokeAppleToken(refreshToken: string): Promise<void> {
  if (!isConfigured()) {
    logger.warn("Apple keys are not configured: token not revoked");
    return;
  }
  try {
    const response = await postForm(APPLE_REVOKE_URL, {
      client_id: appleClientId() ?? "",
      client_secret: await appleClientSecret(),
      token: refreshToken,
      token_type_hint: "refresh_token",
    });
    if (!response.ok) {
      logger.error({ status: response.status }, "Apple token revocation failed");
    }
  } catch (err) {
    logger.error({ err }, "Apple token revocation failed");
  }
}
