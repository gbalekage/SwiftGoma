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

const NAME_PATTERN = /^[\p{L}\p{M}][\p{L}\p{M}' .-]*$/u;

export interface SignUpBody {
  email: string;
  name: string;
}

export function parseSignUp(body: unknown): SignUpBody {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const email = readString(source, "email", issues, EMAIL_RULE);
  const name = readString(source, "name", issues, {
    required: true,
    min: 2,
    max: 80,
    pattern: NAME_PATTERN,
    message: "Invalid name",
  });
  if (issues.length > 0 || !email || !name) throw validationError(issues);
  return { email, name: name.replace(/\s+/g, " ") };
}

export function parseSignUpResend(body: unknown): { email: string } {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const email = readString(source, "email", issues, EMAIL_RULE);
  if (issues.length > 0 || !email) throw validationError(issues);
  return { email };
}

export interface SignUpVerifyBody {
  email: string;
  code: string;
  device: MobileDeviceBody;
}

export function parseSignUpVerify(body: unknown): SignUpVerifyBody {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const email = readString(source, "email", issues, EMAIL_RULE);
  const code = readString(source, "code", issues, OTP_CODE_RULE);
  const device = readMobileDevice(source, issues);
  if (issues.length > 0 || !email || !code || !device)
    throw validationError(issues);
  return { email, code, device };
}
