import { redis } from "../../../lib/redis.ts";
import { TWO_FACTOR_PENDING_MAX_ATTEMPTS } from "../config/auth-policy.ts";
import { AUTH_REDIS_TTL_SECONDS, authRedisKeys } from "../config/redis-keys.ts";
import type { PendingTwoFactorRecord } from "../types.ts";
import { generateToken, sha256Hex } from "./crypto.ts";

const TOKEN_PREFIX = "sgp_";
const TOKEN_MAX_LENGTH = 128;

function keyFor(token: string): string | null {
  if (!token.startsWith(TOKEN_PREFIX) || token.length > TOKEN_MAX_LENGTH)
    return null;
  return authRedisKeys.pendingTwoFactor(sha256Hex(token));
}

export async function createPendingTwoFactor(
  record: Omit<PendingTwoFactorRecord, "createdAt">,
): Promise<{ token: string; expiresInSeconds: number }> {
  const token = `${TOKEN_PREFIX}${generateToken(32)}`;
  const key = authRedisKeys.pendingTwoFactor(sha256Hex(token));
  const ttl = AUTH_REDIS_TTL_SECONDS.pendingTwoFactor;
  const data: PendingTwoFactorRecord = { ...record, createdAt: Date.now() };

  const results = await redis
    .multi()
    .hset(key, { data: JSON.stringify(data), attempts: "0" })
    .expire(key, ttl)
    .exec();
  if (!results || results.some(([err]) => err)) {
    throw new Error("Failed to store pending 2FA state in Redis");
  }

  return { token, expiresInSeconds: ttl };
}

export async function readPendingTwoFactor(
  token: string,
): Promise<PendingTwoFactorRecord | null> {
  const key = keyFor(token);
  if (!key) return null;
  const raw = await redis.hget(key, "data");
  return raw ? (JSON.parse(raw) as PendingTwoFactorRecord) : null;
}

export async function updatePendingTwoFactor(
  token: string,
  patch: Partial<Omit<PendingTwoFactorRecord, "userId" | "createdAt">>,
): Promise<boolean> {
  const key = keyFor(token);
  if (!key) return false;
  const current = await readPendingTwoFactor(token);
  if (!current) return false;
  await redis.hset(key, "data", JSON.stringify({ ...current, ...patch }));
  return true;
}

const CONSUME_SCRIPT = `
local data = redis.call('HGET', KEYS[1], 'data')
if data then redis.call('DEL', KEYS[1]) end
return data
`;

export async function consumePendingTwoFactor(
  token: string,
): Promise<PendingTwoFactorRecord | null> {
  const key = keyFor(token);
  if (!key) return null;
  const raw = (await redis.eval(CONSUME_SCRIPT, 1, key)) as string | null;
  return raw ? (JSON.parse(raw) as PendingTwoFactorRecord) : null;
}

const FAILURE_SCRIPT = `
if redis.call('EXISTS', KEYS[1]) == 0 then return -1 end
local attempts = redis.call('HINCRBY', KEYS[1], 'attempts', 1)
if attempts >= tonumber(ARGV[1]) then redis.call('DEL', KEYS[1]) end
return attempts
`;

export async function recordPendingTwoFactorFailure(
  token: string,
): Promise<{ attemptsLeft: number }> {
  const key = keyFor(token);
  if (!key) return { attemptsLeft: 0 };
  const attempts = (await redis.eval(
    FAILURE_SCRIPT,
    1,
    key,
    String(TWO_FACTOR_PENDING_MAX_ATTEMPTS),
  )) as number;
  if (attempts < 0) return { attemptsLeft: 0 };
  return {
    attemptsLeft: Math.max(TWO_FACTOR_PENDING_MAX_ATTEMPTS - attempts, 0),
  };
}
