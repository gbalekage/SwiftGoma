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

export function parseEmailSignIn(body: unknown): { email: string } {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const email = readString(source, "email", issues, EMAIL_RULE);
  if (issues.length > 0 || !email) throw validationError(issues);
  return { email };
}

export interface EmailSignInVerifyBody {
  email: string;
  code: string;
  device: MobileDeviceBody | null;
}

export function parseEmailSignInVerify(
  body: unknown,
  client: AuthClient,
): EmailSignInVerifyBody {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const email = readString(source, "email", issues, EMAIL_RULE);
  const code = readString(source, "code", issues, OTP_CODE_RULE);
  const device = client === "mobile" ? readMobileDevice(source, issues) : null;
  if (
    issues.length > 0 ||
    !email ||
    !code ||
    (client === "mobile" && !device)
  ) {
    throw validationError(issues);
  }
  return { email, code, device };
}
