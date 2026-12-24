import { UserRole, UserStatus } from "../../../generated/prisma/enums.ts";
import {
  asObject,
  parseLimit,
  parseUuidParam,
  readQueryParam,
  readString,
  validationError,
  type ValidationIssue,
} from "../../auth/validations/common.ts";

export interface ListUsersQuery {
  q: string | null;
  role: UserRole | null;
  status: UserStatus | null;
  cursor: string | null;
  limit: number;
}

function readEnumParam<T extends string>(
  query: unknown,
  key: string,
  allowed: Record<string, T>,
  issues: ValidationIssue[],
): T | null {
  const raw = readQueryParam(query, key);
  if (raw === null) return null;
  const values: string[] = Object.values(allowed);
  if (!values.includes(raw)) {
    issues.push({ field: key, message: `Must be one of: ${values.join(", ")}` });
    return null;
  }
  return raw as T;
}

export function parseListUsersQuery(query: unknown): ListUsersQuery {
  const issues: ValidationIssue[] = [];
  const q = readQueryParam(query, "q");
  if (q !== null && q.length > 100) {
    issues.push({ field: "q", message: "At most 100 characters" });
  }
  const role = readEnumParam(query, "role", UserRole, issues);
  const status = readEnumParam(query, "status", UserStatus, issues);
  const rawCursor = readQueryParam(query, "cursor");
  const limit = parseLimit(readQueryParam(query, "limit"), issues);
  if (issues.length > 0) throw validationError(issues);
  return {
    q,
    role,
    status,
    cursor: rawCursor === null ? null : parseUuidParam(rawCursor, "cursor"),
    limit,
  };
}

export function parseUserId(value: unknown): string {
  return parseUuidParam(value);
}

export function parseAdminReason(body: unknown): { reason: string } {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const reason = readString(source, "reason", issues, {
    required: true,
    min: 10,
    max: 500,
  });
  if (issues.length > 0 || !reason) throw validationError(issues);
  return { reason };
}
