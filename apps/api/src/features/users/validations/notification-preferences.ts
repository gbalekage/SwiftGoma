import type { UserRole } from "../../../generated/prisma/enums.ts";
import {
  asObject,
  validationError,
  type ValidationIssue,
} from "../../auth/validations/common.ts";
import {
  NOTIFICATION_CATEGORIES_BY_ROLE,
  NOTIFICATION_CHANNELS_BY_ROLE,
  type NotificationChannel,
} from "../config/users-policy.ts";
import type { NotificationValues } from "../services/notification-preferences.ts";

const NOT_AVAILABLE = "Not available for this account";

export function parseNotificationPreferences(
  body: unknown,
  role: UserRole,
): NotificationValues {
  const source = asObject(body);
  const issues: ValidationIssue[] = [];
  const patch: NotificationValues = {};
  let valueCount = 0;

  for (const [categoryKey, rawValues] of Object.entries(source)) {
    const category = NOTIFICATION_CATEGORIES_BY_ROLE[role].find(
      (item) => item === categoryKey,
    );
    if (!category) {
      issues.push({ field: categoryKey, message: NOT_AVAILABLE });
      continue;
    }
    if (
      typeof rawValues !== "object" ||
      rawValues === null ||
      Array.isArray(rawValues)
    ) {
      issues.push({ field: categoryKey, message: "Expected an object" });
      continue;
    }

    const values: Partial<Record<NotificationChannel, boolean>> = {};
    for (const [channelKey, value] of Object.entries(rawValues)) {
      const field = `${categoryKey}.${channelKey}`;
      const channel = NOTIFICATION_CHANNELS_BY_ROLE[role].find(
        (item) => item === channelKey,
      );
      if (!channel) {
        issues.push({ field, message: NOT_AVAILABLE });
        continue;
      }
      if (typeof value !== "boolean") {
        issues.push({ field, message: "Expected a boolean" });
        continue;
      }
      values[channel] = value;
      valueCount += 1;
    }
    patch[category] = values;
  }

  if (issues.length === 0 && valueCount === 0) {
    issues.push({ field: "body", message: "Provide at least one preference" });
  }
  if (issues.length > 0) throw validationError(issues);
  return patch;
}
