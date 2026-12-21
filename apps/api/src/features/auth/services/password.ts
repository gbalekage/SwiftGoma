import { forbidden, unauthorized } from "../../../errors/app-error.ts";
import { AuthMethod } from "../../../generated/prisma/enums.ts";
import { logger } from "../../../lib/logger.ts";
import { prisma } from "../../../lib/prisma.ts";
import type { PasswordChange } from "../../../emails/templates/password-changed.ts";
import { PUBLIC_USER_SELECT } from "../../users/types.ts";
import { PASSWORD_LOCK_POLICY } from "../config/auth-policy.ts";
import type { AuthContext } from "../types.ts";
import { canUseApp, invalidOtp } from "../utils/access.ts";
import { recordAuthEvent } from "../utils/auth-events.ts";
import { normalizeEmail } from "../utils/identifiers.ts";
import {
  clearOtp,
  enqueueOtpEmail,
  issueOtp,
  otpSubject,
  verifyOtp,
  type OtpOwner,
} from "../utils/otp.ts";
import {
  burnPasswordTime,
  checkPasswordStrength,
  hashPassword,
  verifyPassword,
} from "../utils/password.ts";
import {
  invalidCredentials,
  passwordAlreadySet,
  passwordNotSet,
  weakPassword,
} from "../utils/password-errors.ts";
import {
  assertSignInNotLocked,
  assertUserNotLocked,
  clearAllPasswordLocks,
  clearSignInFailures,
  clearUserFailures,
  recordSignInFailure,
  recordUserFailure,
} from "../utils/password-lock.ts";
import { assertRecentAuth, markReauthenticated } from "../utils/recent-auth.ts";
import type {
  AuthRequestContext,
  RequestMeta,
} from "../utils/request-context.ts";
import { queueSecurityEmail } from "../utils/security-email.ts";
import { revokeUserSessions } from "../utils/session.ts";
import {
  completePrimarySignIn,
  type SignInDevice,
  type SignInResult,
} from "./sign-in.ts";

const RESET_TARGET = { channel: "email", purpose: "password-reset" } as const;

export interface PasswordStatus {
  hasPassword: boolean;
  changedAt: Date | null;
}

// ─── Helpers ───

const sessionInvalid = () =>
  unauthorized("Session expired or revoked", "SESSION_INVALID");

const roleNotAllowed = () =>
  forbidden("This account cannot use this app", "ROLE_NOT_ALLOWED_ON_CLIENT");

function displayName(user: { name: string | null; email: string }): string {
  return user.name ?? user.email;
}

function assertStrong(
  password: string,
  options: { email: string; current?: string },
): void {
  const weakness = checkPasswordStrength(password, options);
  if (weakness) throw weakPassword(weakness);
}

function sendPasswordChangedEmail(
  user: { email: string; name: string | null },
  change: PasswordChange,
): void {
  queueSecurityEmail({
    template: "password-changed",
    to: user.email,
    data: { name: displayName(user), change },
  });
}

async function onPasswordLocked(
  user: { id: string; email: string; name: string | null },
  meta: RequestMeta,
  scope: "sign-in" | "user",
  notify: boolean,
): Promise<void> {
  const lockSeconds =
    scope === "sign-in"
      ? PASSWORD_LOCK_POLICY.signInLockSeconds
      : PASSWORD_LOCK_POLICY.userLockSeconds;
  await recordAuthEvent({
    type: "password.locked",
    userId: user.id,
    method: AuthMethod.password,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { scope, lockSeconds },
  });
  if (!notify) return;
  queueSecurityEmail({
    template: "password-locked",
    to: user.email,
    data: {
      name: displayName(user),
      lockMinutes: Math.round(lockSeconds / 60),
    },
  });
}

/** Rewrites the hash with the current argon2 cost, unless it changed meanwhile. */
async function rehashPassword(
  userId: string,
  password: string,
  previousHash: string,
): Promise<void> {
  try {
    await prisma.user.updateMany({
      where: { id: userId, passwordHash: previousHash },
      data: { passwordHash: await hashPassword(password) },
    });
  } catch (err) {
    logger.error({ err }, "Password rehash failed");
  }
}

async function loadPasswordUser(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, name: true, passwordHash: true },
  });
  if (!user) throw sessionInvalid();
  return user;
}

// ─── Sign-in ───

export async function signInWithPassword(
  input: { email: string; password: string },
  device: SignInDevice,
  ctx: AuthRequestContext,
): Promise<SignInResult> {
  const email = normalizeEmail(input.email);
  const subject = otpSubject.email(email);
  await assertSignInNotLocked(subject);

  const found = await prisma.user.findUnique({
    where: { email },
    select: { ...PUBLIC_USER_SELECT, passwordHash: true },
  });

  if (!found?.passwordHash || !found.emailVerifiedAt) {
    await burnPasswordTime(input.password);
    await recordSignInFailure(subject);
    await recordAuthEvent({
      type: "login.failed",
      userId: found?.id ?? null,
      method: AuthMethod.password,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      metadata: {
        flow: "sign-in",
        reason: "unknown_or_no_password",
        client: ctx.client,
      },
    });
    throw invalidCredentials();
  }

  const { passwordHash, ...user } = found;
  const check = await verifyPassword(input.password, passwordHash);

  if (!check.valid) {
    const newlyLocked = await recordSignInFailure(subject);
    if (newlyLocked) await onPasswordLocked(user, ctx, "sign-in", true);
    await recordAuthEvent({
      type: "login.failed",
      userId: user.id,
      method: AuthMethod.password,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      metadata: { flow: "sign-in", reason: "bad_password", client: ctx.client },
    });
    throw invalidCredentials();
  }

  await clearSignInFailures(subject);
  if (check.needsRehash) {
    await rehashPassword(user.id, input.password, passwordHash);
  }

  if (!canUseApp(user, ctx)) throw roleNotAllowed();

  return completePrimarySignIn({
    user,
    method: AuthMethod.password,
    device,
    ctx,
  });
}

// ─── Reset ───

export async function requestPasswordReset(
  input: { email: string },
  ctx: AuthRequestContext,
): Promise<{ expiresInMinutes: number }> {
  const email = normalizeEmail(input.email);
  const subject = otpSubject.email(email);
  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      name: true,
      role: true,
      status: true,
      emailVerifiedAt: true,
    },
  });

  const eligible =
    user && user.emailVerifiedAt && canUseApp(user, ctx) ? user : null;

  const owner: OtpOwner = eligible
    ? { subject, userId: eligible.id }
    : { subject };

  const { code, expiresInMinutes } = await issueOtp(RESET_TARGET, owner);

  if (eligible) {
    enqueueOtpEmail(
      {
        channel: "email",
        purpose: "password-reset",
        to: email,
        name: eligible.name ?? email,
      },
      code,
      expiresInMinutes,
    )
      .then(() =>
        recordAuthEvent({
          type: "password.reset_requested",
          userId: eligible.id,
          method: AuthMethod.email_otp,
          ip: ctx.ip,
          userAgent: ctx.userAgent,
          metadata: { client: ctx.client },
        }),
      )
      .catch(async (err: unknown) => {
        logger.error({ err }, "Password reset email could not be queued");
        await clearOtp(RESET_TARGET, subject).catch(() => undefined);
      });
  }

  return { expiresInMinutes };
}

export async function confirmPasswordReset(
  input: { email: string; code: string; newPassword: string },
  ctx: AuthRequestContext,
): Promise<{ ok: true }> {
  const email = normalizeEmail(input.email);
  const subject = otpSubject.email(email);

  // Checked before the code so that a weak password does not burn it.
  assertStrong(input.newPassword, { email });

  const result = await verifyOtp(RESET_TARGET, subject, input.code);
  if (!result.ok) {
    await recordAuthEvent({
      type: result.reason === "locked" ? "otp.locked" : "otp.failed",
      method: AuthMethod.email_otp,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      metadata: {
        flow: "password-reset",
        reason: result.reason,
        client: ctx.client,
      },
    });
    throw invalidOtp(result.reason, result.attemptsLeft);
  }
  if (!result.userId) throw invalidOtp("invalid", 0);

  const user = await prisma.user.findUnique({
    where: { id: result.userId },
    select: { id: true, email: true, name: true },
  });
  if (!user || user.email !== email) throw invalidOtp("invalid", 0);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: await hashPassword(input.newPassword),
      passwordChangedAt: new Date(),
    },
  });

  await clearAllPasswordLocks(subject, user.id);
  await revokeUserSessions(user.id, "password_changed");

  await recordAuthEvent({
    type: "password.reset_completed",
    userId: user.id,
    method: AuthMethod.email_otp,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    metadata: { client: ctx.client },
  });
  sendPasswordChangedEmail(user, "reset");

  return { ok: true };
}

// ─── Management ───

export async function getPasswordStatus(
  userId: string,
): Promise<PasswordStatus> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true, passwordChangedAt: true },
  });
  if (!user) throw sessionInvalid();
  return {
    hasPassword: user.passwordHash !== null,
    changedAt: user.passwordChangedAt,
  };
}

export async function setPassword(
  auth: AuthContext,
  newPassword: string,
  meta: RequestMeta,
): Promise<PasswordStatus> {
  await assertRecentAuth(auth);
  const user = await loadPasswordUser(auth.userId);
  if (user.passwordHash) throw passwordAlreadySet();
  assertStrong(newPassword, { email: user.email });

  const changedAt = new Date();
  const { count } = await prisma.user.updateMany({
    where: { id: user.id, passwordHash: null },
    data: {
      passwordHash: await hashPassword(newPassword),
      passwordChangedAt: changedAt,
    },
  });
  if (count === 0) throw passwordAlreadySet();

  await recordAuthEvent({
    type: "password.changed",
    userId: user.id,
    method: AuthMethod.password,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { change: "set", client: auth.client },
  });
  sendPasswordChangedEmail(user, "set");

  return { hasPassword: true, changedAt };
}

export async function changePassword(
  auth: AuthContext,
  currentPassword: string,
  newPassword: string,
  meta: RequestMeta,
): Promise<PasswordStatus> {
  const user = await loadPasswordUser(auth.userId);
  if (!user.passwordHash) throw passwordNotSet();
  await assertUserNotLocked(user.id);

  const check = await verifyPassword(currentPassword, user.passwordHash);
  if (!check.valid) {
    if (await recordUserFailure(user.id)) {
      await onPasswordLocked(user, meta, "user", false);
    }
    throw invalidCredentials();
  }
  await clearUserFailures(user.id);

  assertStrong(newPassword, { email: user.email, current: currentPassword });

  const changedAt = new Date();
  const { count } = await prisma.user.updateMany({
    where: { id: user.id, passwordHash: user.passwordHash },
    data: {
      passwordHash: await hashPassword(newPassword),
      passwordChangedAt: changedAt,
    },
  });
  if (count === 0) throw invalidCredentials();

  await revokeUserSessions(user.id, "password_changed", {
    exceptSessionId: auth.sessionId,
  });
  await markReauthenticated(auth.sessionId, "password");

  await recordAuthEvent({
    type: "password.changed",
    userId: user.id,
    method: AuthMethod.password,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { change: "changed", client: auth.client },
  });
  sendPasswordChangedEmail(user, "changed");

  return { hasPassword: true, changedAt };
}

export async function removePassword(
  auth: AuthContext,
  meta: RequestMeta,
): Promise<void> {
  await assertRecentAuth(auth);
  const user = await loadPasswordUser(auth.userId);
  if (!user.passwordHash) throw passwordNotSet();

  const { count } = await prisma.user.updateMany({
    where: { id: user.id, passwordHash: { not: null } },
    data: { passwordHash: null, passwordChangedAt: new Date() },
  });
  if (count === 0) throw passwordNotSet();

  await recordAuthEvent({
    type: "password.changed",
    userId: user.id,
    method: AuthMethod.password,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { change: "removed", client: auth.client },
  });
  sendPasswordChangedEmail(user, "removed");
}

// ─── Reauthentication ───

export async function reauthWithPassword(
  auth: AuthContext,
  password: string,
  meta: RequestMeta,
): Promise<{ reauthenticatedUntil: Date }> {
  const user = await loadPasswordUser(auth.userId);
  if (!user.passwordHash) throw passwordNotSet();
  await assertUserNotLocked(user.id);

  const check = await verifyPassword(password, user.passwordHash);
  if (!check.valid) {
    if (await recordUserFailure(user.id)) {
      await onPasswordLocked(user, meta, "user", false);
    }
    await recordAuthEvent({
      type: "login.failed",
      userId: user.id,
      method: AuthMethod.password,
      deviceId: auth.deviceId,
      ip: meta.ip,
      userAgent: meta.userAgent,
      metadata: { flow: "reauth", reason: "bad_password", client: auth.client },
    });
    throw invalidCredentials();
  }

  await clearUserFailures(user.id);
  if (check.needsRehash) {
    await rehashPassword(user.id, password, user.passwordHash);
  }

  const reauthenticatedUntil = await markReauthenticated(
    auth.sessionId,
    "password",
  );
  await recordAuthEvent({
    type: "reauth.succeeded",
    userId: user.id,
    method: AuthMethod.password,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { method: "password", client: auth.client },
  });

  return { reauthenticatedUntil };
}
