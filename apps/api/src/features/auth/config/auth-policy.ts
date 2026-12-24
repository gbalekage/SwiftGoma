import {
  OAuthProvider,
  SessionKind,
  UserRole,
} from "../../../generated/prisma/enums.ts";
import type { AuthClient } from "../types.ts";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export const TWO_FACTOR_REQUIRED_ROLES: ReadonlySet<UserRole> = new Set([
  UserRole.admin,
  UserRole.seller,
  UserRole.rider,
]);

export const DEVICE_APPROVAL_ROLES: ReadonlySet<UserRole> = new Set([
  UserRole.buyer,
  UserRole.rider,
]);

export const CLIENT_ALLOWED_ROLES: Record<AuthClient, ReadonlySet<UserRole>> = {
  seller: new Set([UserRole.seller]),
  admin: new Set([UserRole.admin]),
  mobile: new Set([UserRole.buyer, UserRole.rider]),
};

export const OAUTH_POLICY = {
  nonceTtlSeconds: 300,
  maxTokenAgeSeconds: 600,
  clockToleranceSeconds: 30,
} as const;

export const OAUTH_ALLOWED_CLIENTS: Record<
  OAuthProvider,
  ReadonlySet<AuthClient>
> = {
  [OAuthProvider.google]: new Set<AuthClient>(["mobile", "seller"]),
  [OAuthProvider.apple]: new Set<AuthClient>(["mobile"]),
};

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

export const ADMIN_SESSION_POLICY = {
  idleMs: 12 * HOUR_MS,
  absoluteMs: 7 * DAY_MS,
} as const;

export function sessionPolicyFor(
  kind: SessionKind,
  role: UserRole,
): { idleMs: number; absoluteMs: number } {
  return role === UserRole.admin ? ADMIN_SESSION_POLICY : SESSION_POLICY[kind];
}

export const OTP_POLICY = {
  emailTtlSeconds: 10 * 60,
  smsTtlSeconds: 5 * 60,
  maxAttempts: 5,
  resendCooldownSeconds: 60,
} as const;

export const PASSWORD_POLICY = {
  minLength: 10,
  maxLength: 128,
  maxBytes: 512,
} as const;

export const PASSWORD_LOCK_POLICY = {
  signInMaxFailures: 10,
  signInWindowSeconds: 900,
  signInLockSeconds: 900,
  userMaxFailures: 5,
  userWindowSeconds: 900,
  userLockSeconds: 900,
} as const;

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
  window: 1,
  secretBytes: 20,
} as const;

export const TWO_FACTOR_POLICY = {
  setupTtlSeconds: 15 * 60,
  freshSessionSeconds: 15 * 60,
  userMaxFailures: 10,
  userFailureWindowSeconds: 60 * 60,
  userLockSeconds: 30 * 60,
  recoveryCodesLowThreshold: 3,
} as const;

export const RECOVERY_CODE_COUNT = 10;
export const TWO_FACTOR_PENDING_MAX_ATTEMPTS = 5;
export const DEVICE_APPROVAL_TTL_SECONDS = 5 * 60;
export const DEVICE_APPROVAL_POLICY = {
  matchCodeMin: 10,
  matchCodeMax: 99,
} as const;
export const RIDER_INVITATION_TTL_SECONDS = 7 * 24 * 60 * 60;

export const PASSKEY_POLICY = {
  maxPerUser: 10,
  challengeTtlSeconds: 300,
  reauthChallengeTtlSeconds: 120,
  nameMaxLength: 50,
  rpName: "SwiftGoma",
} as const;

export const REAUTH_POLICY = {
  windowSeconds: 300,
} as const;

export const ACCOUNT_DELETION_GRACE_DAYS = 30;
