import { redis } from "../../../lib/redis.ts";
import { PASSWORD_LOCK_POLICY } from "../config/auth-policy.ts";
import { authRedisKeys } from "../config/redis-keys.ts";
import { passwordLocked, passwordSignInLocked } from "./password-errors.ts";

const NEWLY_LOCKED = -1;

/**
 * KEYS[1] = failure counter, KEYS[2] = lock.
 * ARGV = window seconds, max failures, lock seconds.
 * Returns -1 when this call set the lock, otherwise the failure count
 * (or 0 when the threshold was reached but the lock already existed).
 */
const FAILURE_SCRIPT = `
local failures = redis.call('INCR', KEYS[1])
if failures == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
if failures < tonumber(ARGV[2]) then return failures end
redis.call('DEL', KEYS[1])
if redis.call('SET', KEYS[2], '1', 'EX', ARGV[3], 'NX') then return ${NEWLY_LOCKED} end
return 0
`;

/** -2: no key, no lock. -1: key without expiry, full lock duration. */
async function lockRetryAfter(
  lockKey: string,
  lockSeconds: number,
): Promise<number | null> {
  const ttl = await redis.ttl(lockKey);
  if (ttl === -2) return null;
  return ttl === -1 ? lockSeconds : ttl;
}

async function recordFailure(
  failuresKey: string,
  lockKey: string,
  windowSeconds: number,
  maxFailures: number,
  lockSeconds: number,
): Promise<boolean> {
  const result = (await redis.eval(
    FAILURE_SCRIPT,
    2,
    failuresKey,
    lockKey,
    String(windowSeconds),
    String(maxFailures),
    String(lockSeconds),
  )) as number;
  return result === NEWLY_LOCKED;
}

// ─── Sign-in (per email subject, known or not) ───

export async function assertSignInNotLocked(subject: string): Promise<void> {
  const retryAfter = await lockRetryAfter(
    authRedisKeys.passwordSignInLock(subject),
    PASSWORD_LOCK_POLICY.signInLockSeconds,
  );
  if (retryAfter !== null) throw passwordSignInLocked(retryAfter);
}

/** True when this failure set the lock. */
export function recordSignInFailure(subject: string): Promise<boolean> {
  return recordFailure(
    authRedisKeys.passwordSignInFailures(subject),
    authRedisKeys.passwordSignInLock(subject),
    PASSWORD_LOCK_POLICY.signInWindowSeconds,
    PASSWORD_LOCK_POLICY.signInMaxFailures,
    PASSWORD_LOCK_POLICY.signInLockSeconds,
  );
}

export async function clearSignInFailures(subject: string): Promise<void> {
  await redis.del(authRedisKeys.passwordSignInFailures(subject));
}

// ─── Signed-in user (change, reauth) ───

export async function assertUserNotLocked(userId: string): Promise<void> {
  const retryAfter = await lockRetryAfter(
    authRedisKeys.passwordUserLock(userId),
    PASSWORD_LOCK_POLICY.userLockSeconds,
  );
  if (retryAfter !== null) throw passwordLocked(retryAfter);
}

/** True when this failure set the lock. */
export function recordUserFailure(userId: string): Promise<boolean> {
  return recordFailure(
    authRedisKeys.passwordUserFailures(userId),
    authRedisKeys.passwordUserLock(userId),
    PASSWORD_LOCK_POLICY.userWindowSeconds,
    PASSWORD_LOCK_POLICY.userMaxFailures,
    PASSWORD_LOCK_POLICY.userLockSeconds,
  );
}

export async function clearUserFailures(userId: string): Promise<void> {
  await redis.del(authRedisKeys.passwordUserFailures(userId));
}

/** After a reset: counters and locks, for the email subject and the user. */
export async function clearAllPasswordLocks(
  subject: string,
  userId: string,
): Promise<void> {
  await redis.del(
    authRedisKeys.passwordSignInFailures(subject),
    authRedisKeys.passwordSignInLock(subject),
    authRedisKeys.passwordUserFailures(userId),
    authRedisKeys.passwordUserLock(userId),
  );
}
