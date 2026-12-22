import { PASSWORD_POLICY } from "../config/auth-policy.ts";
import type { AuthClient } from "../types.ts";
import {
  asObject,
  EMAIL_RULE,
  OTP_CODE_RULE,
  readMobileDevice,
  readString,
  validationError,
  type MobileDeviceBody,
  type ValidationIssue,
} from "./common.ts";

/**
 * Passwords are never trimmed: readString would trim, so they have their own
 * reader. Strength rules are checked in the service, not here.
 */
function readPassword(
  source: Record<string, unknown>,
  key: string,
  issues: ValidationIssue[],
): string | null {
  const value = source[key];
  if (value === undefined || value === null || value === "") {
    issues.push({ field: key, message: "Required" });
    return null;
  }
  if (typeof value !== "string") {
    issues.push({ field: key, message: "Expected a string" });
    return null;
  }
  if ([...value].length > PASSWORD_POLICY.maxLength) {
    issues.push({
      field: key,
      message: `At most ${PASSWORD_POLICY.maxLength} characters`,
    });
    return null;
  }
  if (Buffer.byteLength(value, "utf8") > PASSWORD_POLICY.maxBytes) {
    issues.push({
      field: key,
      message: `At most ${PASSWORD_POLICY.maxBytes} bytes`,
    });
    return null;
  }
  return value;
}

export interface PasswordSignInBody {
  email: string;
  password: string;
  device: MobileDeviceBody | null;
}

export function parsePasswordSignIn(
  body: unknown,
  client: AuthClient,
): PasswordSignInBody {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const email = readString(source, "email", issues, EMAIL_RULE);
  const password = readPassword(source, "password", issues);
  const device = client === "mobile" ? readMobileDevice(source, issues) : null;
  if (
    issues.length > 0 ||
    !email ||
    !password ||
    (client === "mobile" && !device)
  ) {
    throw validationError(issues);
  }
  return { email, password, device };
}

export function parsePasswordResetRequest(body: unknown): { email: string } {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const email = readString(source, "email", issues, EMAIL_RULE);
  if (issues.length > 0 || !email) throw validationError(issues);
  return { email };
}

export interface PasswordResetConfirmBody {
  email: string;
  code: string;
  newPassword: string;
}

export function parsePasswordResetConfirm(
  body: unknown,
): PasswordResetConfirmBody {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const email = readString(source, "email", issues, EMAIL_RULE);
  const code = readString(source, "code", issues, OTP_CODE_RULE);
  const newPassword = readPassword(source, "newPassword", issues);
  if (issues.length > 0 || !email || !code || !newPassword) {
    throw validationError(issues);
  }
  return { email, code, newPassword };
}

export function parseSetPassword(body: unknown): { newPassword: string } {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const newPassword = readPassword(source, "newPassword", issues);
  if (issues.length > 0 || !newPassword) throw validationError(issues);
  return { newPassword };
}

export function parseChangePassword(body: unknown): {
  currentPassword: string;
  newPassword: string;
} {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const currentPassword = readPassword(source, "currentPassword", issues);
  const newPassword = readPassword(source, "newPassword", issues);
  if (issues.length > 0 || !currentPassword || !newPassword) {
    throw validationError(issues);
  }
  return { currentPassword, newPassword };
}

export function parsePasswordReauth(body: unknown): { password: string } {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const password = readPassword(source, "password", issues);
  if (issues.length > 0 || !password) throw validationError(issues);
  return { password };
}
