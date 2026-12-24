import { UserRole } from "../../../generated/prisma/enums.ts";

export const ADDRESS_LIMIT = 10;

export const GOMA_DELIVERY_ZONE = {
  minLat: -1.74,
  maxLat: -1.55,
  minLng: 29.1,
  maxLng: 29.26,
} as const;

export const AVATAR_POLICY = {
  maxBytes: 5 * 1024 * 1024,
  minSide: 128,
  outputSide: 512,
  contentTypes: ["image/jpeg", "image/png", "image/webp"],
} as const;

export type NotificationCategory =
  | "orders"
  | "promotions"
  | "deliveries"
  | "payouts"
  | "subscription"
  | "team";

export type NotificationChannel = "push" | "email";

export const NOTIFICATION_CATEGORIES_BY_ROLE: Record<
  UserRole,
  readonly NotificationCategory[]
> = {
  [UserRole.buyer]: ["orders", "promotions"],
  [UserRole.rider]: ["deliveries", "payouts"],
  [UserRole.seller]: ["orders", "payouts", "subscription", "team"],
  [UserRole.admin]: [],
};

export const NOTIFICATION_CHANNELS_BY_ROLE: Record<
  UserRole,
  readonly NotificationChannel[]
> = {
  [UserRole.buyer]: ["push", "email"],
  [UserRole.rider]: ["push", "email"],
  [UserRole.seller]: ["email"],
  [UserRole.admin]: [],
};

export const NOTIFICATION_DEFAULTS: Record<
  NotificationCategory,
  Record<NotificationChannel, boolean>
> = {
  orders: { push: true, email: true },
  promotions: { push: false, email: false },
  deliveries: { push: true, email: true },
  payouts: { push: true, email: true },
  subscription: { push: true, email: true },
  team: { push: true, email: true },
};
