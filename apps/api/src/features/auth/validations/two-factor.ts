import {
  asObject,
  readString,
  validationError,
  type StringRule,
  type ValidationIssue,
} from "./common.ts";

const TOTP_PATTERN = /^\d(?:\s*\d){5}$/;
const RECOVERY_PATTERN = /^[A-Za-z0-9](?:[\s-]*[A-Za-z0-9]){9}$/;

const TOTP_CODE_RULE: StringRule = {
  required: true,
  max: 16,
  pattern: TOTP_PATTERN,
  message: "Code must be 6 digits",
};

const RECOVERY_CODE_RULE: StringRule = {
  required: true,
  max: 24,
  pattern: RECOVERY_PATTERN,
  message: "Recovery code must be 10 characters",
};

const ANY_TWO_FACTOR_CODE_RULE: StringRule = {
  required: true,
  max: 24,
  message: "Enter a 6-digit code or a recovery code",
};

const PENDING_TOKEN_RULE: StringRule = { required: true, max: 128 };

function stripSpaces(code: string): string {
  return code.replace(/\s/g, "");
}

export function parseTotpCode(body: unknown): { code: string } {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const code = readString(source, "code", issues, TOTP_CODE_RULE);
  if (issues.length > 0 || !code) throw validationError(issues);
  return { code: stripSpaces(code) };
}

export interface PendingTwoFactorBody {
  pendingToken: string;
  code: string;
}

export function parseVerifyTotp(body: unknown): PendingTwoFactorBody {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const pendingToken = readString(
    source,
    "pendingToken",
    issues,
    PENDING_TOKEN_RULE,
  );
  const code = readString(source, "code", issues, TOTP_CODE_RULE);
  if (issues.length > 0 || !pendingToken || !code) {
    throw validationError(issues);
  }
  return { pendingToken, code: stripSpaces(code) };
}

export function parseVerifyRecoveryCode(body: unknown): PendingTwoFactorBody {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const pendingToken = readString(
    source,
    "pendingToken",
    issues,
    PENDING_TOKEN_RULE,
  );
  const code = readString(source, "code", issues, RECOVERY_CODE_RULE);
  if (issues.length > 0 || !pendingToken || !code) {
    throw validationError(issues);
  }
  return { pendingToken, code };
}

export function parseDisableTwoFactor(body: unknown): { code: string | null } {
  const source = asObject(body ?? {});
  const issues: ValidationIssue[] = [];
  const code = readString(source, "code", issues, {
    ...ANY_TWO_FACTOR_CODE_RULE,
    required: false,
  });
  if (code && !TOTP_PATTERN.test(code) && !RECOVERY_PATTERN.test(code)) {
    issues.push({ field: "code", message: ANY_TWO_FACTOR_CODE_RULE.message! });
  }
  if (issues.length > 0) throw validationError(issues);
  return { code };
}
