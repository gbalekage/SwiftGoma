import { AppError, conflict, forbidden } from "../../../errors/app-error.ts";
import { Prisma } from "../../../generated/prisma/client.ts";
import {
  AuthMethod,
  SessionKind,
  UserRole,
  UserStatus,
  type DevicePlatform,
} from "../../../generated/prisma/enums.ts";
import { logger } from "../../../lib/logger.ts";
import { prisma } from "../../../lib/prisma.ts";
import { redis } from "../../../lib/redis.ts";
import { PUBLIC_USER_SELECT, type PublicUser } from "../../users/types.ts";
import {
  CLIENT_ALLOWED_ROLES,
  SELF_SIGN_UP_ROLES,
  TWO_FACTOR_REQUIRED_ROLES,
} from "../config/auth-policy.ts";
import { AUTH_REDIS_TTL_SECONDS, authRedisKeys } from "../config/redis-keys.ts";
import { recordAuthEvent } from "../utils/auth-events.ts";
import { resolveDevice } from "../utils/device.ts";
import { normalizeEmail } from "../utils/identifiers.ts";
import {
  clearOtp,
  deliverOtp,
  issueOtp,
  otpSubject,
  verifyOtp,
  type OtpDelivery,
  type OtpOwner,
} from "../utils/otp.ts";
import type { AuthRequestContext } from "../utils/request-context.ts";
import { createSession, type CreatedSession } from "../utils/session.ts";

const SIGN_UP_TARGET = {
  channel: "email",
  purpose: "email-verification",
} as const;

interface PendingSignUp {
  name: string;
  createdAt: number;
}

export interface SignUpDevice {
  platform: DevicePlatform;
  key: string | null;
  name: string | null;
}

export interface SignUpResult {
  user: PublicUser;
  session: CreatedSession;
  isNewUser: boolean;
  twoFactorSetupRequired: boolean;
  deviceKey: string | null;
}

function signUpRole(ctx: AuthRequestContext): UserRole {
  const role = SELF_SIGN_UP_ROLES[ctx.client];
  if (!role)
    throw forbidden(
      "Sign-up is not available on this app",
      "SIGN_UP_NOT_ALLOWED",
    );
  return role;
}

function canUseApp(
  user: { status: UserStatus; role: UserRole },
  ctx: AuthRequestContext,
): boolean {
  return (
    user.status === UserStatus.active &&
    CLIENT_ALLOWED_ROLES[ctx.client].has(user.role)
  );
}

function invalidOtp(reason: string, attemptsLeft: number): AppError {
  return new AppError(400, "INVALID_OTP", "Invalid or expired code", {
    details: { reason, attemptsLeft },
  });
}

async function savePendingSignUp(subject: string, name: string): Promise<void> {
  const data: PendingSignUp = { name, createdAt: Date.now() };
  await redis.set(
    authRedisKeys.signUp(subject),
    JSON.stringify(data),
    "EX",
    AUTH_REDIS_TTL_SECONDS.otpEmail,
  );
}

async function readPendingSignUp(
  subject: string,
): Promise<PendingSignUp | null> {
  const raw = await redis.get(authRedisKeys.signUp(subject));
  return raw ? (JSON.parse(raw) as PendingSignUp) : null;
}

async function deletePendingSignUp(subject: string): Promise<void> {
  await redis.del(authRedisKeys.signUp(subject)).catch(() => undefined);
}

async function issueSignUpCode(
  email: string,
  pendingName: string | null,
  ctx: AuthRequestContext,
): Promise<{ expiresInMinutes: number }> {
  const subject = otpSubject.email(email);
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, role: true, status: true },
  });

  let owner: OtpOwner = { subject };
  let delivery: OtpDelivery | null = null;

  if (user) {
    if (canUseApp(user, ctx)) {
      owner = { subject, userId: user.id };
      delivery = {
        channel: "email",
        purpose: "sign-in",
        to: email,
        name: user.name ?? email,
      };
    }
  } else if (pendingName) {
    owner = { subject, intent: "sign-up" };
    delivery = {
      channel: "email",
      purpose: "email-verification",
      to: email,
      name: email,
    };
  }

  const { code, expiresInMinutes } = await issueOtp(SIGN_UP_TARGET, owner);
  if (!user && pendingName) await savePendingSignUp(subject, pendingName);

  if (delivery) {
    deliverOtp(delivery, code, expiresInMinutes)
      .then(() =>
        recordAuthEvent({
          type: "otp.sent",
          userId: user?.id ?? null,
          method: AuthMethod.email_otp,
          ip: ctx.ip,
          userAgent: ctx.userAgent,
          metadata: { flow: "sign-up", existingAccount: Boolean(user) },
        }),
      )
      .catch(async (err: unknown) => {
        logger.error({ err }, "Sign-up OTP delivery failed");
        await clearOtp(SIGN_UP_TARGET, subject).catch(() => undefined);
      });
  }

  return { expiresInMinutes };
}

async function createAccount(
  email: string,
  name: string,
  role: UserRole,
  ctx: AuthRequestContext,
): Promise<{ user: PublicUser; isNewUser: boolean }> {
  try {
    const user = await prisma.user.create({
      data: { email, name, role, emailVerifiedAt: new Date() },
      select: PUBLIC_USER_SELECT,
    });
    await recordAuthEvent({
      type: "account.created",
      userId: user.id,
      method: AuthMethod.email_otp,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      metadata: { client: ctx.client, role },
    });
    return { user, isNewUser: true };
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const existing = await prisma.user.findUnique({
        where: { email },
        select: PUBLIC_USER_SELECT,
      });
      if (existing) return { user: existing, isNewUser: false };
    }
    throw err;
  }
}

async function markEmailVerified(
  user: PublicUser,
  ctx: AuthRequestContext,
): Promise<PublicUser> {
  if (user.emailVerifiedAt) return user;
  const verifiedAt = new Date();
  await prisma.user.update({
    where: { id: user.id },
    data: { emailVerifiedAt: verifiedAt },
  });
  await recordAuthEvent({
    type: "email.verified",
    userId: user.id,
    method: AuthMethod.email_otp,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  });
  return { ...user, emailVerifiedAt: verifiedAt };
}


export async function startSignUp(
  input: { email: string; name: string },
  ctx: AuthRequestContext,
): Promise<{ expiresInMinutes: number }> {
  signUpRole(ctx);
  return issueSignUpCode(normalizeEmail(input.email), input.name, ctx);
}

export async function resendSignUpCode(
  input: { email: string },
  ctx: AuthRequestContext,
): Promise<{ expiresInMinutes: number }> {
  signUpRole(ctx);
  const email = normalizeEmail(input.email);
  const pending = await readPendingSignUp(otpSubject.email(email));
  return issueSignUpCode(email, pending?.name ?? null, ctx);
}

export async function verifySignUp(
  input: { email: string; code: string },
  device: SignUpDevice,
  ctx: AuthRequestContext,
): Promise<SignUpResult> {
  const role = signUpRole(ctx);
  const email = normalizeEmail(input.email);
  const subject = otpSubject.email(email);

  const result = await verifyOtp(SIGN_UP_TARGET, subject, input.code);
  if (!result.ok) {
    if (result.reason !== "invalid") await deletePendingSignUp(subject);
    throw invalidOtp(result.reason, result.attemptsLeft);
  }

  let user: PublicUser;
  let isNewUser = false;

  if (result.userId) {
    const existing = await prisma.user.findUnique({
      where: { id: result.userId },
      select: PUBLIC_USER_SELECT,
    });
    if (!existing) throw invalidOtp("invalid", 0);
    user = existing;
  } else if (result.intent === "sign-up") {
    const pending = await readPendingSignUp(subject);
    if (!pending) throw invalidOtp("expired", 0);
    ({ user, isNewUser } = await createAccount(email, pending.name, role, ctx));
    await deletePendingSignUp(subject);
  } else {
    throw invalidOtp("invalid", 0);
  }

  if (!canUseApp(user, ctx)) {
    throw forbidden(
      "This account cannot use this app",
      "ROLE_NOT_ALLOWED_ON_CLIENT",
    );
  }
  
  if (user.twoFactorEnabled) {
    throw conflict(
      "This account uses two-factor sign-in",
      "TWO_FACTOR_SIGN_IN_REQUIRED",
    );
  }

  user = await markEmailVerified(user, ctx);

  const { device: resolved, newKey } = await resolveDevice({
    userId: user.id,
    platform: device.platform,
    presentedKey: device.key,
    name: device.name,
    userAgent: ctx.userAgent,
  });

  const session = await createSession({
    userId: user.id,
    deviceId: resolved.id,
    kind: SessionKind.mobile_bearer,
    authMethod: AuthMethod.email_otp,
    twoFactorVerified: false,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  });

  const lastLoginAt = new Date();
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt } });
  await recordAuthEvent({
    type: "login.succeeded",
    userId: user.id,
    method: AuthMethod.email_otp,
    deviceId: resolved.id,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    metadata: { flow: "sign-up", isNewUser, newDevice: newKey !== null },
  });

  return {
    user: { ...user, lastLoginAt },
    session,
    isNewUser,
    twoFactorSetupRequired: TWO_FACTOR_REQUIRED_ROLES.has(user.role),
    deviceKey: newKey,
  };
}
