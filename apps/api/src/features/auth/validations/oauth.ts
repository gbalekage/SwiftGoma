import { OAuthProvider } from "../../../generated/prisma/enums.ts";
import type { AuthClient } from "../types.ts";
import {
  asObject,
  readMobileDevice,
  readString,
  validationError,
  type MobileDeviceBody,
  type StringRule,
  type ValidationIssue,
} from "./common.ts";

const TOKEN_RULE: StringRule = { required: true, max: 4096 };
const NONCE_RULE: StringRule = { required: true, max: 128 };
const AUTHORIZATION_CODE_RULE: StringRule = { max: 1024 };
const NAME_RULE: StringRule = { max: 80 };

const PROVIDERS: readonly string[] = Object.values(OAuthProvider);

export function parseOAuthProvider(value: unknown): OAuthProvider {
  if (typeof value !== "string" || !PROVIDERS.includes(value)) {
    throw validationError([
      { field: "provider", message: "Must be google or apple" },
    ]);
  }
  return value as OAuthProvider;
}

export interface OAuthTokenBody {
  token: string;
  nonce: string;
  authorizationCode: string | null;
  name: string | null;
}

export interface OAuthSignInBody extends OAuthTokenBody {
  device: MobileDeviceBody | null;
}

function readTokenBody(
  source: Record<string, unknown>,
  provider: OAuthProvider,
  issues: ValidationIssue[],
): Partial<OAuthTokenBody> {
  const tokenField =
    provider === OAuthProvider.google ? "idToken" : "identityToken";
  const token = readString(source, tokenField, issues, TOKEN_RULE);
  const nonce = readString(source, "nonce", issues, NONCE_RULE);
  if (provider === OAuthProvider.google) {
    return { token: token ?? undefined, nonce: nonce ?? undefined };
  }
  return {
    token: token ?? undefined,
    nonce: nonce ?? undefined,
    authorizationCode: readString(
      source,
      "authorizationCode",
      issues,
      AUTHORIZATION_CODE_RULE,
    ),
    name: readString(source, "name", issues, NAME_RULE),
  };
}

export function parseOAuthSignIn(
  body: unknown,
  provider: OAuthProvider,
  client: AuthClient,
): OAuthSignInBody {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const parsed = readTokenBody(source, provider, issues);
  const device = client === "mobile" ? readMobileDevice(source, issues) : null;
  if (
    issues.length > 0 ||
    !parsed.token ||
    !parsed.nonce ||
    (client === "mobile" && !device)
  ) {
    throw validationError(issues);
  }
  return {
    token: parsed.token,
    nonce: parsed.nonce,
    authorizationCode: parsed.authorizationCode ?? null,
    name: parsed.name ?? null,
    device,
  };
}

export function parseOAuthLink(
  body: unknown,
  provider: OAuthProvider,
): OAuthTokenBody {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const parsed = readTokenBody(source, provider, issues);
  if (issues.length > 0 || !parsed.token || !parsed.nonce) {
    throw validationError(issues);
  }
  return {
    token: parsed.token,
    nonce: parsed.nonce,
    authorizationCode: parsed.authorizationCode ?? null,
    name: parsed.name ?? null,
  };
}
