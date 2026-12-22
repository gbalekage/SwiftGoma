import {
  createRemoteJWKSet,
  errors,
  jwtVerify,
  type JWTPayload,
  type JWTVerifyGetKey,
} from "jose";
import { env } from "../../../config/env.ts";
import { logger } from "../../../lib/logger.ts";
import { OAUTH_POLICY } from "../config/auth-policy.ts";
import { safeEqualString, sha256Hex } from "./crypto.ts";
import {
  oauthNonceInvalid,
  oauthNotConfigured,
  oauthTokenInvalid,
} from "./oauth-errors.ts";

export const GOOGLE_ISSUERS = [
  "https://accounts.google.com",
  "accounts.google.com",
];
export const APPLE_ISSUER = "https://appleid.apple.com";

const googleJwks = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
const appleJwks = createRemoteJWKSet(
  new URL("https://appleid.apple.com/auth/keys"),
);

export interface OAuthProfile {
  sub: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  /** Google Workspace domain (`hd` claim); null for Apple and consumer Google accounts. */
  hostedDomain: string | null;
}

export interface VerifyTokenOptions {
  keys?: JWTVerifyGetKey;
  audiences?: readonly string[];
}

async function verifyIdToken(
  provider: "google" | "apple",
  token: string,
  keys: JWTVerifyGetKey,
  issuer: string | string[],
  audiences: readonly string[],
): Promise<JWTPayload> {
  if (audiences.length === 0) throw oauthNotConfigured();
  try {
    const { payload } = await jwtVerify(token, keys, {
      algorithms: ["RS256"],
      issuer,
      audience: [...audiences],
      maxTokenAge: OAUTH_POLICY.maxTokenAgeSeconds,
      clockTolerance: OAUTH_POLICY.clockToleranceSeconds,
      requiredClaims: ["sub", "iat", "exp"],
    });
    return payload;
  } catch (err) {
    if (err instanceof errors.JOSEError) {
      logger.warn(
        { provider, code: err.code, reason: err.message },
        "OAuth token rejected",
      );
      throw oauthTokenInvalid();
    }
    throw err;
  }
}

function readSub(payload: JWTPayload): string {
  if (typeof payload.sub !== "string" || payload.sub === "") {
    throw oauthTokenInvalid();
  }
  return payload.sub;
}

function readOptionalString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function assertNonce(payload: JWTPayload, expected: string): void {
  const actual = payload.nonce;
  if (typeof actual !== "string" || !safeEqualString(actual, expected)) {
    throw oauthNonceInvalid();
  }
}

export async function verifyGoogleIdToken(
  idToken: string,
  nonce: string,
  options: VerifyTokenOptions = {},
): Promise<OAuthProfile> {
  const payload = await verifyIdToken(
    "google",
    idToken,
    options.keys ?? googleJwks,
    GOOGLE_ISSUERS,
    options.audiences ?? env.GOOGLE_CLIENT_IDS,
  );
  assertNonce(payload, nonce);
  return {
    sub: readSub(payload),
    email: readOptionalString(payload.email),
    emailVerified: payload.email_verified === true,
    name: readOptionalString(payload.name),
    hostedDomain: readOptionalString(payload.hd),
  };
}

export async function verifyAppleIdentityToken(
  identityToken: string,
  nonce: string,
  options: VerifyTokenOptions = {},
): Promise<OAuthProfile> {
  const payload = await verifyIdToken(
    "apple",
    identityToken,
    options.keys ?? appleJwks,
    APPLE_ISSUER,
    options.audiences ?? env.APPLE_CLIENT_IDS,
  );
  assertNonce(payload, sha256Hex(nonce));
  return {
    sub: readSub(payload),
    email: readOptionalString(payload.email),
    emailVerified:
      payload.email_verified === true || payload.email_verified === "true",
    name: null,
    hostedDomain: null,
  };
}
