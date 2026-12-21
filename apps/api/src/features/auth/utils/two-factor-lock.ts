import { logger } from "../../../lib/logger.ts";
import { redis } from "../../../lib/redis.ts";
import { TWO_FACTOR_POLICY } from "../config/auth-policy.ts";
import { authRedisKeys } from "../config/redis-keys.ts";
import { recordAuthEvent } from "./auth-events.ts";
import type { RequestMeta } from "./request-context.ts";
import { getEmailRecipient, queueSecurityEmail } from "./security-email.ts";
import { twoFactorLocked } from "./two-factor-errors.ts";

const NEWLY_LOCKED = -1;
const ALREADY_LOCKED = -2;

const FAILURE_SCRIPT = `
local failures = redis.call('INCR', KEYS[1])
if failures == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
if failures < tonumber(ARGV[2]) then return failures end
redis.call('DEL', KEYS[1])
if redis.call('SET', KEYS[2], '1', 'EX', ARGV[3], 'NX') then return ${NEWLY_LOCKED} end
return ${ALREADY_LOCKED}
`;

export interface TwoFactorFailureResult {
  locked: boolean;
  failuresLeft: number;
}

export async function assertNotLocked(userId: string): Promise<void> {
  const ttl = await redis.ttl(authRedisKeys.twoFactorLock(userId));
  if (ttl === -1) return;
  throw twoFactorLocked(ttl > 0 ? ttl : TWO_FACTOR_POLICY.userLockSeconds);
}

export async function recordFailure(
  userId: string,
  meta: RequestMeta,
): Promise<TwoFactorFailureResult> {
  const result = (await redis.eval(
    FAILURE_SCRIPT,
    2,
    authRedisKeys.twoFactorFailures(userId),
    authRedisKeys.twoFactorLock(userId),
    String(TWO_FACTOR_POLICY.userFailureWindowSeconds),
    String(TWO_FACTOR_POLICY.userMaxFailures),
    String(TWO_FACTOR_POLICY.userLockSeconds),
  )) as number;

  if (result === NEWLY_LOCKED) {
    await onLocked(userId, meta);
    return { locked: true, failuresLeft: 0 };
  }
  if (result === ALREADY_LOCKED) {
    return { locked: true, failuresLeft: 0 };
  }
  return {
    locked: false,
    failuresLeft: Math.max(TWO_FACTOR_POLICY.userMaxFailures - result, 0),
  };
}

export async function clearFailures(userId: string): Promise<void> {
  await redis.del(authRedisKeys.twoFactorFailures(userId));
}

async function onLocked(userId: string, meta: RequestMeta): Promise<void> {
  await recordAuthEvent({
    type: "two_factor.locked",
    userId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: {
      failures: TWO_FACTOR_POLICY.userMaxFailures,
      lockSeconds: TWO_FACTOR_POLICY.userLockSeconds,
    },
  });

  try {
    const recipient = await getEmailRecipient(userId);
    if (!recipient) return;
    queueSecurityEmail({
      template: "two-factor-locked",
      to: recipient.to,
      data: {
        name: recipient.name,
        lockMinutes: Math.round(TWO_FACTOR_POLICY.userLockSeconds / 60),
      },
    });
  } catch (err) {
    logger.error({ err }, "Could not send the 2FA lock email");
  }
}
