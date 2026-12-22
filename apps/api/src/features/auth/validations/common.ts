import { AppError } from "../../../errors/app-error.ts";

export interface ValidationIssue {
  field: string;
  message: string;
}

export function validationError(issues: ValidationIssue[]): AppError {
  return new AppError(400, "VALIDATION_ERROR", "Invalid request", {
    details: { issues },
  });
}

export function asObject(
  value: unknown,
  field = "body",
): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw validationError([{ field, message: "Expected a JSON object" }]);
  }
  return value as Record<string, unknown>;
}

export interface StringRule {
  required?: boolean;
  min?: number;
  max: number;
  pattern?: RegExp;
  message?: string;
}

export function readString(
  source: Record<string, unknown>,
  key: string,
  issues: ValidationIssue[],
  rule: StringRule,
  path = key,
): string | null {
  const value = source[key];
  if (value === undefined || value === null || value === "") {
    if (rule.required) issues.push({ field: path, message: "Required" });
    return null;
  }
  if (typeof value !== "string") {
    issues.push({ field: path, message: "Expected a string" });
    return null;
  }
  const trimmed = value.trim();
  if (rule.min !== undefined && trimmed.length < rule.min) {
    issues.push({ field: path, message: `At least ${rule.min} characters` });
    return null;
  }
  if (trimmed.length > rule.max) {
    issues.push({ field: path, message: `At most ${rule.max} characters` });
    return null;
  }
  if (rule.pattern && !rule.pattern.test(trimmed)) {
    issues.push({ field: path, message: rule.message ?? "Invalid format" });
    return null;
  }
  return trimmed;
}

export const EMAIL_RULE: StringRule = {
  required: true,
  max: 254,
  pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  message: "Invalid email address",
};

export const OTP_CODE_RULE: StringRule = {
  required: true,
  max: 6,
  pattern: /^\d{6}$/,
  message: "Code must be 6 digits",
};

const MOBILE_PLATFORMS = ["ios", "android"] as const;
export type MobilePlatform = (typeof MOBILE_PLATFORMS)[number];

export interface MobileDeviceBody {
  platform: MobilePlatform;
  key: string | null;
  name: string | null;
}

export function readMobileDevice(
  source: Record<string, unknown>,
  issues: ValidationIssue[],
): MobileDeviceBody | null {
  const raw = source.device;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    issues.push({ field: "device", message: "Required" });
    return null;
  }
  const device = raw as Record<string, unknown>;

  const platform = readString(
    device,
    "platform",
    issues,
    { required: true, max: 10 },
    "device.platform",
  );
  const key = readString(device, "key", issues, { max: 128 }, "device.key");
  const name = readString(device, "name", issues, { max: 100 }, "device.name");

  if (!platform) return null;
  if (!(MOBILE_PLATFORMS as readonly string[]).includes(platform)) {
    issues.push({
      field: "device.platform",
      message: "Must be ios or android",
    });
    return null;
  }
  return { platform: platform as MobilePlatform, key, name };
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseUuidParam(value: unknown, field = "id"): string {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw validationError([{ field, message: "Must be a UUID" }]);
  }
  return value.toLowerCase();
}

export function readQueryParam(query: unknown, key: string): string | null {
  if (typeof query !== "object" || query === null) return null;
  const value = (query as Record<string, unknown>)[key];
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export function parseLimit(
  raw: string | null,
  issues: ValidationIssue[],
  fallback = 20,
  max = 50,
): number {
  if (raw === null) return fallback;
  const value = /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
  if (!Number.isInteger(value) || value < 1 || value > max) {
    issues.push({
      field: "limit",
      message: `Must be an integer between 1 and ${max}`,
    });
    return fallback;
  }
  return value;
}
