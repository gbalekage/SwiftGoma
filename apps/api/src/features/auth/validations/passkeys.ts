import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { SensitiveAction } from "../../../generated/prisma/enums.ts";
import { PASSKEY_POLICY } from "../config/auth-policy.ts";
import type { ReauthInput } from "../services/passkeys.ts";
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

const CHALLENGE_ID_RULE: StringRule = { required: true, max: 64 };
const CREDENTIAL_ID_RULE: StringRule = { required: true, max: 1024 };
const OPTIONAL_NAME_RULE: StringRule = {
  min: 1,
  max: PASSKEY_POLICY.nameMaxLength,
};
const REQUIRED_NAME_RULE: StringRule = {
  ...OPTIONAL_NAME_RULE,
  required: true,
};
const PURPOSE_RULE: StringRule = { required: true, max: 10 };
const ACTION_RULE: StringRule = { required: true, max: 32 };
const REFERENCE_ID_RULE: StringRule = { required: true, max: 100 };

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SENSITIVE_ACTIONS: readonly string[] = Object.values(SensitiveAction);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readCredential(
  source: Record<string, unknown>,
  issues: ValidationIssue[],
): Record<string, unknown> | null {
  const raw = source.response;
  if (!isPlainObject(raw)) {
    issues.push({ field: "response", message: "Expected an object" });
    return null;
  }
  let valid =
    readString(raw, "id", issues, CREDENTIAL_ID_RULE, "response.id") !== null;
  if (raw.type !== "public-key") {
    issues.push({ field: "response.type", message: 'Must be "public-key"' });
    valid = false;
  }
  if (!isPlainObject(raw.response)) {
    issues.push({ field: "response.response", message: "Expected an object" });
    valid = false;
  }
  return valid ? raw : null;
}

export interface PasskeyRegistrationBody {
  challengeId: string;
  response: RegistrationResponseJSON;
  name: string | null;
}

export function parsePasskeyRegistrationVerify(
  body: unknown,
): PasskeyRegistrationBody {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const challengeId = readString(
    source,
    "challengeId",
    issues,
    CHALLENGE_ID_RULE,
  );
  const response = readCredential(source, issues);
  const name = readString(source, "name", issues, OPTIONAL_NAME_RULE);
  if (issues.length > 0 || !challengeId || !response) {
    throw validationError(issues);
  }
  return {
    challengeId,
    response: response as unknown as RegistrationResponseJSON,
    name,
  };
}

export interface PasskeySignInBody {
  challengeId: string;
  response: AuthenticationResponseJSON;
  device: MobileDeviceBody | null;
}

export function parsePasskeySignInVerify(
  body: unknown,
  client: AuthClient,
): PasskeySignInBody {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const challengeId = readString(
    source,
    "challengeId",
    issues,
    CHALLENGE_ID_RULE,
  );
  const response = readCredential(source, issues);
  const device = client === "mobile" ? readMobileDevice(source, issues) : null;
  if (
    issues.length > 0 ||
    !challengeId ||
    !response ||
    (client === "mobile" && !device)
  ) {
    throw validationError(issues);
  }
  return {
    challengeId,
    response: response as unknown as AuthenticationResponseJSON,
    device,
  };
}

export function parseReauthOptions(body: unknown): ReauthInput {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const purpose = readString(source, "purpose", issues, PURPOSE_RULE);
  if (purpose === "reauth" && issues.length === 0) return { purpose };
  if (purpose !== null && purpose !== "reauth" && purpose !== "confirm") {
    issues.push({ field: "purpose", message: "Must be reauth or confirm" });
  }
  if (purpose !== "confirm") throw validationError(issues);

  const action = readString(source, "action", issues, ACTION_RULE);
  if (action && !SENSITIVE_ACTIONS.includes(action)) {
    issues.push({
      field: "action",
      message: `Must be one of: ${SENSITIVE_ACTIONS.join(", ")}`,
    });
  }
  const referenceId = readString(
    source,
    "referenceId",
    issues,
    REFERENCE_ID_RULE,
  );
  if (issues.length > 0 || !action || !referenceId) {
    throw validationError(issues);
  }
  return { purpose, action: action as SensitiveAction, referenceId };
}

export interface PasskeyReauthVerifyBody {
  challengeId: string;
  response: AuthenticationResponseJSON;
}

export function parseReauthVerify(body: unknown): PasskeyReauthVerifyBody {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const challengeId = readString(
    source,
    "challengeId",
    issues,
    CHALLENGE_ID_RULE,
  );
  const response = readCredential(source, issues);
  if (issues.length > 0 || !challengeId || !response) {
    throw validationError(issues);
  }
  return {
    challengeId,
    response: response as unknown as AuthenticationResponseJSON,
  };
}

export function parsePasskeyRename(body: unknown): { name: string } {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const name = readString(source, "name", issues, REQUIRED_NAME_RULE);
  if (issues.length > 0 || !name) throw validationError(issues);
  return { name };
}

export function parsePasskeyId(value: unknown): string {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw validationError([{ field: "id", message: "Must be a UUID" }]);
  }
  return value.toLowerCase();
}
