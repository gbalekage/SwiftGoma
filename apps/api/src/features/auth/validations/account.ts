import {
  asObject,
  EMAIL_RULE,
  OTP_CODE_RULE,
  parseLimit,
  readQueryParam,
  readString,
  validationError,
  type ValidationIssue,
} from "./common.ts";

export function parseDeleteAccount(body: unknown): { reason: string | null } {
  if (body === undefined || body === null) return { reason: null };
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const reason = readString(source, "reason", issues, { max: 500 });
  if (issues.length > 0) throw validationError(issues);
  return { reason };
}

export function parseEmailChangeRequest(body: unknown): { newEmail: string } {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const newEmail = readString(source, "newEmail", issues, EMAIL_RULE);
  if (issues.length > 0 || !newEmail) throw validationError(issues);
  return { newEmail };
}

export function parseEmailChangeConfirm(body: unknown): { code: string } {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const code = readString(source, "code", issues, OTP_CODE_RULE);
  if (issues.length > 0 || !code) throw validationError(issues);
  return { code };
}

export function parseSecurityEventsQuery(query: unknown): {
  cursor: bigint | null;
  limit: number;
} {
  const issues: ValidationIssue[] = [];
  const rawCursor = readQueryParam(query, "cursor");
  let cursor: bigint | null = null;
  if (rawCursor !== null) {
    if (/^\d{1,19}$/.test(rawCursor)) cursor = BigInt(rawCursor);
    else issues.push({ field: "cursor", message: "Invalid cursor" });
  }
  const limit = parseLimit(readQueryParam(query, "limit"), issues);
  if (issues.length > 0) throw validationError(issues);
  return { cursor, limit };
}
