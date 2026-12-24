import type { Prisma } from "../../../generated/prisma/client.ts";
import type { UserRole } from "../../../generated/prisma/enums.ts";
import { prisma } from "../../../lib/prisma.ts";
import { userNotFound } from "../../auth/utils/account-errors.ts";
import {
  NOTIFICATION_CATEGORIES_BY_ROLE,
  NOTIFICATION_CHANNELS_BY_ROLE,
  NOTIFICATION_DEFAULTS,
  type NotificationCategory,
  type NotificationChannel,
} from "../config/users-policy.ts";

const ALWAYS_ON = ["security_email", "security_sms"] as const;

export type NotificationValues = Partial<
  Record<NotificationCategory, Partial<Record<NotificationChannel, boolean>>>
>;

export interface NotificationPreferences {
  categories: NotificationValues;
  channels: readonly NotificationChannel[];
  alwaysOn: readonly string[];
}

function readStoredValue(
  stored: Prisma.JsonValue,
  category: NotificationCategory,
  channel: NotificationChannel,
): boolean | null {
  if (typeof stored !== "object" || stored === null || Array.isArray(stored)) {
    return null;
  }
  const values = stored[category];
  if (typeof values !== "object" || values === null || Array.isArray(values)) {
    return null;
  }
  const value = values[channel];
  return typeof value === "boolean" ? value : null;
}

function mergeChosenValues(
  role: UserRole,
  stored: Prisma.JsonValue,
  patch: NotificationValues,
): NotificationValues {
  const chosen: NotificationValues = {};
  for (const category of NOTIFICATION_CATEGORIES_BY_ROLE[role]) {
    const values: Partial<Record<NotificationChannel, boolean>> = {};
    for (const channel of NOTIFICATION_CHANNELS_BY_ROLE[role]) {
      const value =
        patch[category]?.[channel] ??
        readStoredValue(stored, category, channel);
      if (value !== null) values[channel] = value;
    }
    if (Object.keys(values).length > 0) chosen[category] = values;
  }
  return chosen;
}

function resolveValues(
  role: UserRole,
  stored: Prisma.JsonValue,
): NotificationValues {
  const resolved: NotificationValues = {};
  for (const category of NOTIFICATION_CATEGORIES_BY_ROLE[role]) {
    const values: Partial<Record<NotificationChannel, boolean>> = {};
    for (const channel of NOTIFICATION_CHANNELS_BY_ROLE[role]) {
      values[channel] =
        readStoredValue(stored, category, channel) ??
        NOTIFICATION_DEFAULTS[category][channel];
    }
    resolved[category] = values;
  }
  return resolved;
}

function toPreferences(
  role: UserRole,
  categories: NotificationValues,
): NotificationPreferences {
  return {
    categories,
    channels: NOTIFICATION_CHANNELS_BY_ROLE[role],
    alwaysOn: ALWAYS_ON,
  };
}

export async function getNotificationPreferences(
  userId: string,
): Promise<NotificationPreferences> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, notificationPreferences: true },
  });
  if (!user) throw userNotFound();
  return toPreferences(
    user.role,
    resolveValues(user.role, user.notificationPreferences),
  );
}

export async function updateNotificationPreferences(
  userId: string,
  patch: NotificationValues,
): Promise<NotificationPreferences> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${userId}::uuid FOR UPDATE`;

    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { role: true, notificationPreferences: true },
    });
    if (!user) throw userNotFound();

    const chosen = mergeChosenValues(
      user.role,
      user.notificationPreferences,
      patch,
    );
    await tx.user.update({
      where: { id: userId },
      data: { notificationPreferences: chosen },
    });
    return toPreferences(user.role, resolveValues(user.role, chosen));
  });
}
