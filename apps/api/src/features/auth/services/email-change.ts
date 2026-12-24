import { Prisma } from "../../../generated/prisma/client.ts";
import { prisma } from "../../../lib/prisma.ts";
import { redis } from "../../../lib/redis.ts";
import { PUBLIC_USER_SELECT, type PublicUser } from "../../users/types.ts";
import { AUTH_REDIS_TTL_SECONDS, authRedisKeys } from "../config/redis-keys.ts";
import type { AuthContext } from "../types.ts";
import { invalidOtp } from "../utils/access.ts";
import {
  emailChangeExpired,
  emailTaken,
  sameEmail,
  userNotFound,
} from "../utils/account-errors.ts";
import { recordAuthEvent } from "../utils/auth-events.ts";
import { maskEmail, normalizeEmail } from "../utils/identifiers.ts";
import {
  acquireOtpCooldown,
  clearOtp,
  enqueueOtpEmail,
  issueOtp,
  otpSubject,
  verifyOtp,
} from "../utils/otp.ts";
import { assertRecentAuth } from "../utils/recent-auth.ts";
import type { RequestMeta } from "../utils/request-context.ts";
import { queueSecurityEmail } from "../utils/security-email.ts";
import { revokeUserSessions } from "../utils/session.ts";

const EMAIL_CHANGE_TARGET = {
  channel: "email",
  purpose: "email-change",
} as const;

const EXPIRES_IN_MINUTES = Math.round(AUTH_REDIS_TTL_SECONDS.otpEmail / 60);

export async function requestEmailChange(
  auth: AuthContext,
  input: { newEmail: string },
  meta: RequestMeta,
): Promise<{ expiresInMinutes: number }> {
  await assertRecentAuth(auth);
  const newEmail = normalizeEmail(input.newEmail);

  const user = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: { email: true, name: true },
  });
  if (!user) throw userNotFound();
  if (newEmail === user.email) throw sameEmail();

  // Taken address: same answer as the normal case, nothing sent or stored.
  const taken = await prisma.user.findUnique({
    where: { email: newEmail },
    select: { id: true },
  });
  if (taken) {
    await acquireOtpCooldown(EMAIL_CHANGE_TARGET, otpSubject.user(auth.userId));
    return { expiresInMinutes: EXPIRES_IN_MINUTES };
  }

  const subject = otpSubject.user(auth.userId);
  const changeKey = authRedisKeys.emailChange(auth.userId);
  const { code, expiresInMinutes } = await issueOtp(EMAIL_CHANGE_TARGET, {
    subject,
    userId: auth.userId,
  });

  try {
    await redis.set(changeKey, newEmail, "EX", AUTH_REDIS_TTL_SECONDS.otpEmail);
    await enqueueOtpEmail(
      {
        channel: "email",
        purpose: "email-change",
        to: newEmail,
        name: user.name ?? user.email,
      },
      code,
      expiresInMinutes,
    );
  } catch (err) {
    await clearOtp(EMAIL_CHANGE_TARGET, subject).catch(() => undefined);
    await redis.del(changeKey).catch(() => undefined);
    throw err;
  }

  await recordAuthEvent({
    type: "email.change_requested",
    userId: auth.userId,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { client: auth.client, newEmail: maskEmail(newEmail) },
  });

  return { expiresInMinutes };
}

export async function confirmEmailChange(
  auth: AuthContext,
  input: { code: string },
  meta: RequestMeta,
): Promise<{ user: PublicUser }> {
  const changeKey = authRedisKeys.emailChange(auth.userId);
  const newEmail = await redis.get(changeKey);
  if (!newEmail) throw emailChangeExpired();

  const subject = otpSubject.user(auth.userId);
  const result = await verifyOtp(EMAIL_CHANGE_TARGET, subject, input.code);
  if (!result.ok) {
    if (result.reason !== "invalid") {
      await redis.del(changeKey).catch(() => undefined);
    }
    throw invalidOtp(result.reason, result.attemptsLeft);
  }
  if (result.userId !== auth.userId) throw invalidOtp("invalid", 0);

  const previous = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: { email: true, name: true },
  });
  if (!previous) throw userNotFound();

  let user: PublicUser;
  try {
    user = await prisma.user.update({
      where: { id: auth.userId },
      data: { email: newEmail, emailVerifiedAt: new Date() },
      select: PUBLIC_USER_SELECT,
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      await redis.del(changeKey).catch(() => undefined);
      throw emailTaken();
    }
    throw err;
  }

  await clearOtp(EMAIL_CHANGE_TARGET, subject);
  await redis.del(changeKey);

  const revokedSessions = await revokeUserSessions(
    auth.userId,
    "email_changed",
    { exceptSessionId: auth.sessionId },
  );

  const name = user.name ?? previous.email;
  queueSecurityEmail({
    template: "email-changed-old",
    to: previous.email,
    data: { name, newEmail: maskEmail(newEmail) },
  });
  queueSecurityEmail({
    template: "email-changed-new",
    to: newEmail,
    data: { name },
  });

  await recordAuthEvent({
    type: "email.changed",
    userId: auth.userId,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: {
      change: "email",
      client: auth.client,
      revokedSessions,
      previousEmail: maskEmail(previous.email),
      newEmail: maskEmail(newEmail),
    },
  });

  return { user };
}
