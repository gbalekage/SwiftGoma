import type { JobsOptions } from "bullmq";
import { enqueueEmail } from "../../../emails/enqueue.ts";
import type { OtpPurpose as EmailOtpPurpose } from "../../../emails/send-otp.ts";
import { sendOtpEmail } from "../../../emails/send-otp.ts";
import { AppError } from "../../../errors/app-error.ts";
import { redis } from "../../../lib/redis.ts";
import { sendOtpSms, type SmsOtpPurpose } from "../../../sms/otp.ts";
import { OTP_POLICY } from "../config/auth-policy.ts";
import { AUTH_REDIS_TTL_SECONDS, authRedisKeys } from "../config/redis-keys.ts";
import type { OtpIntent, OtpRecordHash, OtpTarget } from "../types.ts";
import { generateNumericCode, hmacHex } from "./crypto.ts";
import { normalizeEmail, toE164 } from "./identifiers.ts";

const CODE_LENGTH = 6;
const CODE_PATTERN = /^\d{6}$/;

export const otpSubject = {
  email: (email: string) => hmacHex(normalizeEmail(email), "subject:email"),
  phone: (phone: string) => hmacHex(toE164(phone), "subject:phone"),
  user: (userId: string) => userId,
  action: (userId: string, referenceId: string) =>
    authRedisKeys.actionSubject(userId, referenceId),
} as const;

export type OtpDelivery =
  | { channel: "email"; purpose: EmailOtpPurpose; to: string; name: string }
  | { channel: "sms"; purpose: SmsOtpPurpose; to: string };

export type EmailOtpDelivery = Extract<OtpDelivery, { channel: "email" }>;

const OTP_EMAIL_JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  backoff: { type: "exponential", delay: 2_000 },
  removeOnComplete: true,
  removeOnFail: true,
};

export async function enqueueOtpEmail(
  delivery: EmailOtpDelivery,
  code: string,
  expiresInMinutes: number,
): Promise<void> {
  await enqueueEmail(
    {
      template: "otp",
      to: delivery.to,
      data: {
        name: delivery.name,
        code,
        purpose: delivery.purpose,
        expiresInMinutes,
      },
    },
    OTP_EMAIL_JOB_OPTIONS,
  );
}

export interface OtpOwner {
  subject: string;
  userId?: string;
  referenceId?: string;
  intent?: OtpIntent;
}

export type VerifyOtpResult =
  | {
      ok: true;
      userId: string | null;
      referenceId: string | null;
      intent: OtpIntent | null;
    }
  | {
      ok: false;
      reason: "expired" | "invalid" | "locked";
      attemptsLeft: number;
    };

function ttlSeconds(target: OtpTarget): number {
  return target.channel === "email"
    ? AUTH_REDIS_TTL_SECONDS.otpEmail
    : AUTH_REDIS_TTL_SECONDS.otpSms;
}

function hashCode(target: OtpTarget, subject: string, code: string): string {
  return hmacHex(code, `otp:${target.channel}:${target.purpose}:${subject}`);
}

function toTarget(delivery: OtpDelivery): OtpTarget {
  return delivery.channel === "email"
    ? { channel: "email", purpose: delivery.purpose }
    : { channel: "sms", purpose: delivery.purpose };
}

export async function acquireOtpCooldown(
  target: OtpTarget,
  subject: string,
): Promise<void> {
  const cooldownKey = authRedisKeys.otpCooldown(target, subject);
  const acquired = await redis.set(
    cooldownKey,
    "1",
    "EX",
    AUTH_REDIS_TTL_SECONDS.otpCooldown,
    "NX",
  );

  if (acquired !== "OK") {
    const retryAfterSeconds = Math.max(await redis.ttl(cooldownKey), 1);
    throw new AppError(
      429,
      "OTP_COOLDOWN",
      "Please wait before requesting a new code",
      { details: { retryAfterSeconds } },
    );
  }
}

export async function issueOtp(
  target: OtpTarget,
  owner: OtpOwner,
): Promise<{ code: string; expiresInMinutes: number }> {
  const cooldownKey = authRedisKeys.otpCooldown(target, owner.subject);
  await acquireOtpCooldown(target, owner.subject);

  const code = generateNumericCode(CODE_LENGTH);
  const key = authRedisKeys.otp(target, owner.subject);
  const ttl = ttlSeconds(target);
  const record: OtpRecordHash = {
    codeHash: hashCode(target, owner.subject, code),
    attempts: "0",
    createdAt: String(Date.now()),
    ...(owner.userId ? { userId: owner.userId } : {}),
    ...(owner.referenceId ? { referenceId: owner.referenceId } : {}),
    ...(owner.intent ? { intent: owner.intent } : {}),
  };

  try {
    const results = await redis
      .multi()
      .del(key)
      .hset(key, record)
      .expire(key, ttl)
      .exec();
    if (!results || results.some(([err]) => err)) {
      throw new Error("Failed to store OTP in Redis");
    }
  } catch (err) {
    await redis.del(cooldownKey).catch(() => undefined);
    throw err;
  }

  return { code, expiresInMinutes: Math.round(ttl / 60) };
}

export async function deliverOtp(
  delivery: OtpDelivery,
  code: string,
  expiresInMinutes: number,
): Promise<void> {
  if (delivery.channel === "email") {
    await sendOtpEmail(delivery.to, {
      name: delivery.name,
      code,
      purpose: delivery.purpose,
      expiresInMinutes,
    });
  } else {
    await sendOtpSms(delivery.to, {
      code,
      purpose: delivery.purpose,
      expiresInMinutes,
    });
  }
}

export async function sendOtp(
  delivery: OtpDelivery,
  owner: OtpOwner,
): Promise<{ expiresInMinutes: number }> {
  const target = toTarget(delivery);
  const { code, expiresInMinutes } = await issueOtp(target, owner);

  try {
    await deliverOtp(delivery, code, expiresInMinutes);
  } catch (err) {
    await clearOtp(target, owner.subject).catch(() => undefined);
    throw err;
  }

  return { expiresInMinutes };
}

const VERIFY_SCRIPT = `
local stored = redis.call('HGET', KEYS[1], 'codeHash')
if not stored then return {'expired'} end
local attempts = redis.call('HINCRBY', KEYS[1], 'attempts', 1)
if stored == ARGV[1] then
  local fields = redis.call('HMGET', KEYS[1], 'userId', 'referenceId', 'intent')
  redis.call('DEL', KEYS[1])
  return {'ok', fields[1] or '', fields[2] or '', fields[3] or ''}
end
local maxAttempts = tonumber(ARGV[2])
if attempts >= maxAttempts then
  redis.call('DEL', KEYS[1])
  return {'locked'}
end
return {'invalid', tostring(maxAttempts - attempts)}
`;

export async function verifyOtp(
  target: OtpTarget,
  subject: string,
  code: string,
): Promise<VerifyOtpResult> {
  const normalized = code.trim();
  if (!CODE_PATTERN.test(normalized)) {
    return {
      ok: false,
      reason: "invalid",
      attemptsLeft: OTP_POLICY.maxAttempts,
    };
  }

  const reply = (await redis.eval(
    VERIFY_SCRIPT,
    1,
    authRedisKeys.otp(target, subject),
    hashCode(target, subject, normalized),
    String(OTP_POLICY.maxAttempts),
  )) as string[];

  switch (reply[0]) {
    case "ok":
      return {
        ok: true,
        userId: reply[1] || null,
        referenceId: reply[2] || null,
        intent: reply[3] === "sign-up" ? "sign-up" : null,
      };
    case "invalid":
      return { ok: false, reason: "invalid", attemptsLeft: Number(reply[1]) };
    case "locked":
      return { ok: false, reason: "locked", attemptsLeft: 0 };
    default:
      return { ok: false, reason: "expired", attemptsLeft: 0 };
  }
}

export async function clearOtp(
  target: OtpTarget,
  subject: string,
): Promise<void> {
  await redis.del(
    authRedisKeys.otp(target, subject),
    authRedisKeys.otpCooldown(target, subject),
  );
}
