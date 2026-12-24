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

const DAY_PATTERN = /^20\d{2}-\d{2}-\d{2}$/;
const GOMA_UTC_OFFSET = "+02:00";
const DAY_START = "00:00:00.000";
const DAY_END = "23:59:59.999";

export interface ListUsersQuery {
  q: string | null;
  role: UserRole | null;
  status: UserStatus | null;
  createdFrom: Date | null;
  createdTo: Date | null;
  phoneVerified: boolean | null;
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
    issues.push({
      field: key,
      message: `Must be one of: ${values.join(", ")}`,
    });
    return null;
  }
  return raw as T;
}

function isCalendarDay(value: string): boolean {
  if (!DAY_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function readGomaDayParam(
  query: unknown,
  key: string,
  time: string,
  issues: ValidationIssue[],
): Date | null {
  const raw = readQueryParam(query, key);
  if (raw === null) return null;
  if (!isCalendarDay(raw)) {
    issues.push({ field: key, message: "Must be a valid date (YYYY-MM-DD)" });
    return null;
  }
  return new Date(`${raw}T${time}${GOMA_UTC_OFFSET}`);
}

function readBooleanParam(
  query: unknown,
  key: string,
  issues: ValidationIssue[],
): boolean | null {
  const raw = readQueryParam(query, key);
  if (raw === null) return null;
  if (raw !== "true" && raw !== "false") {
    issues.push({ field: key, message: "Must be true or false" });
    return null;
  }
  return raw === "true";
}

export function parseListUsersQuery(query: unknown): ListUsersQuery {
  const issues: ValidationIssue[] = [];
  const q = readQueryParam(query, "q");
  if (q !== null && q.length > 100) {
    issues.push({ field: "q", message: "At most 100 characters" });
  }
  const role = readEnumParam(query, "role", UserRole, issues);
  const status = readEnumParam(query, "status", UserStatus, issues);
  const createdFrom = readGomaDayParam(query, "createdFrom", DAY_START, issues);
  const createdTo = readGomaDayParam(query, "createdTo", DAY_END, issues);
  if (createdFrom && createdTo && createdFrom > createdTo) {
    issues.push({
      field: "createdTo",
      message: "Must not be before createdFrom",
    });
  }
  const phoneVerified = readBooleanParam(query, "phoneVerified", issues);
  const rawCursor = readQueryParam(query, "cursor");
  const limit = parseLimit(readQueryParam(query, "limit"), issues);
  if (issues.length > 0) throw validationError(issues);
  return {
    q,
    role,
    status,
    createdFrom,
    createdTo,
    phoneVerified,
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
