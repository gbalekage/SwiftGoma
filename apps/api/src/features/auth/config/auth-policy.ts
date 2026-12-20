import { SessionKind, UserRole } from "../../../generated/prisma/enums.ts";
import type { AuthClient } from "../types.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

export const PHONE_REQUIRED_ROLES: ReadonlySet<UserRole> = new Set([
  UserRole.seller,
  UserRole.rider,
]);

export const TWO_FACTOR_REQUIRED_ROLES: ReadonlySet<UserRole> = new Set([
  UserRole.admin,
  UserRole.seller,
  UserRole.rider,
]);

export const DEVICE_APPROVAL_ROLES: ReadonlySet<UserRole> = new Set([
  UserRole.buyer,
  UserRole.rider,
]);

/** Roles allowed to sign in on each app. */
export const CLIENT_ALLOWED_ROLES: Record<AuthClient, ReadonlySet<UserRole>> = {
  seller: new Set([UserRole.seller]),
  admin: new Set([UserRole.admin]),
  mobile: new Set([UserRole.buyer, UserRole.rider]),
};

/** Who may create an account alone (email + code). Seller and rider have their own flows. */
export const SELF_SIGN_UP_ROLES: Partial<Record<AuthClient, UserRole>> = {
  mobile: UserRole.buyer,
};

export const SESSION_POLICY = {
  [SessionKind.web_cookie]: { idleMs: 7 * DAY_MS, absoluteMs: 30 * DAY_MS },
  [SessionKind.mobile_bearer]: {
    idleMs: 60 * DAY_MS,
    absoluteMs: 180 * DAY_MS,
  },
} as const satisfies Record<
  SessionKind,
  { idleMs: number; absoluteMs: number }
>;

export const OTP_POLICY = {
  emailTtlSeconds: 10 * 60,
  smsTtlSeconds: 5 * 60,
  maxAttempts: 5,
  resendCooldownSeconds: 60,
} as const;

export const PASSWORD_POLICY = {
  minLength: 10,
  maxLength: 128,
} as const;

/** argon2id cost. Raising it later is safe: old hashes are re-hashed at the next sign-in. */
export const ARGON2_PARAMS = {
  memoryKiB: 19_456,
  passes: 2,
  parallelism: 1,
  tagLength: 32,
  saltLength: 16,
} as const;

export const TOTP_POLICY = {
  issuer: "SwiftGoma",
  digits: 6,
  periodSeconds: 30,
  /** Accept the previous and next 30 s step (clock drift). */
  window: 1,
  secretBytes: 20,
} as const;

export const RECOVERY_CODE_COUNT = 10;
export const TWO_FACTOR_PENDING_MAX_ATTEMPTS = 5;
export const DEVICE_APPROVAL_TTL_SECONDS = 5 * 60;
export const RIDER_INVITATION_TTL_SECONDS = 7 * 24 * 60 * 60;