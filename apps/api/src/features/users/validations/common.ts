import { DRC_PHONE_HINT, normalizePhone } from "../../../lib/sms.ts";
import {
  readString,
  type StringRule,
  type ValidationIssue,
} from "../../auth/validations/common.ts";

export const NAME_PATTERN = /^[\p{L}\p{M}][\p{L}\p{M}' .-]*$/u;
const NO_CONTROL_CHARACTERS = /^\P{Cc}*$/u;
const COORDINATE_FACTOR = 1_000_000;

export interface ReadOptions {
  required?: boolean;
}

export type TextRule = Pick<StringRule, "required" | "min" | "max">;

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export function readName(
  source: Record<string, unknown>,
  key: string,
  issues: ValidationIssue[],
  options: ReadOptions = {},
): string | null {
  const name = readString(source, key, issues, {
    ...options,
    min: 2,
    max: 80,
    pattern: NAME_PATTERN,
    message: "Invalid name",
  });
  return name === null ? null : name.replace(/\s+/g, " ");
}

export function readText(
  source: Record<string, unknown>,
  key: string,
  issues: ValidationIssue[],
  rule: TextRule,
): string | null {
  return readString(source, key, issues, {
    ...rule,
    pattern: NO_CONTROL_CHARACTERS,
    message: "Control characters are not allowed",
  });
}

export function readDrcPhone(
  source: Record<string, unknown>,
  key: string,
  issues: ValidationIssue[],
  options: ReadOptions = {},
): string | null {
  const phone = readString(source, key, issues, { ...options, max: 30 });
  if (phone === null) return null;
  try {
    return `+${normalizePhone(phone)}`;
  } catch {
    issues.push({ field: key, message: DRC_PHONE_HINT });
    return null;
  }
}

function readCoordinate(
  source: Record<string, unknown>,
  key: string,
  issues: ValidationIssue[],
): number | null {
  const value = source[key];
  if (value === undefined || value === null) {
    issues.push({ field: key, message: "Required" });
    return null;
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    issues.push({ field: key, message: "Expected a number" });
    return null;
  }
  return Math.round(value * COORDINATE_FACTOR) / COORDINATE_FACTOR;
}

export function readCoordinates(
  source: Record<string, unknown>,
  issues: ValidationIssue[],
): Coordinates | null {
  const latitude = readCoordinate(source, "latitude", issues);
  const longitude = readCoordinate(source, "longitude", issues);
  if (latitude === null || longitude === null) return null;
  return { latitude, longitude };
}
