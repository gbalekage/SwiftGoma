import type { Prisma } from "../../../generated/prisma/client.ts";
import {
  DeviceStatus,
  UserStatus,
  type AuthMethod,
  type SessionKind,
  type UserRole,
} from "../../../generated/prisma/enums.ts";
import { logger } from "../../../lib/logger.ts";
import { prisma } from "../../../lib/prisma.ts";
import { redis } from "../../../lib/redis.ts";
import {
  sessionPolicyFor,
  TWO_FACTOR_REQUIRED_ROLES,
} from "../config/auth-policy.ts";
import { AUTH_REDIS_TTL_SECONDS, authRedisKeys } from "../config/redis-keys.ts";
import type { CachedSession, SessionRevokeReason } from "../types.ts";
import { generateToken, sha256Hex } from "./crypto.ts";
import { disconnectSessions } from "../../../lib/realtime.ts";

const TOKEN_PREFIX = "swg_";
const TOKEN_MAX_LENGTH = 128;

export interface CreateSessionInput {
  userId: string;
  role: UserRole;
  deviceId: string;
  kind: SessionKind;
  authMethod: AuthMethod;
  twoFactorVerified: boolean;
  ip?: string | null;
  userAgent?: string | null;
}

export interface CreatedSession {
  token: string;
  sessionId: string;
  expiresAt: Date;
  absoluteExpiresAt: Date;
}

export function hashSessionToken(token: string): string {
  return sha256Hex(token);
}

function computeExpiresAt(
  kind: SessionKind,
  role: UserRole,
  now: number,
  absoluteExpiresAt: Date,
): Date {
  return new Date(
    Math.min(
      now + sessionPolicyFor(kind, role).idleMs,
      absoluteExpiresAt.getTime(),
    ),
  );
}

export async function createSession(
  input: CreateSessionInput,
  db: Prisma.TransactionClient = prisma,
): Promise<CreatedSession> {
  const now = Date.now();
  const policy = sessionPolicyFor(input.kind, input.role);
  const absoluteExpiresAt = new Date(now + policy.absoluteMs);
  const expiresAt = computeExpiresAt(
    input.kind,
    input.role,
    now,
    absoluteExpiresAt,
  );
  const token = `${TOKEN_PREFIX}${generateToken(32)}`;

  const session = await db.session.create({
    data: {
      userId: input.userId,
      deviceId: input.deviceId,
      kind: input.kind,
      tokenHash: hashSessionToken(token),
      authMethod: input.authMethod,
      twoFactorVerifiedAt: input.twoFactorVerified ? new Date(now) : null,
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
      lastActiveAt: new Date(now),
      expiresAt,
      absoluteExpiresAt,
    },
    select: { id: true },
  });

  return { token, sessionId: session.id, expiresAt, absoluteExpiresAt };
}

// While Redis is down, ioredis queues commands instead of failing: skip the
// cache so that sessions are read from the database right away.
function isCacheReady(): boolean {
  return redis.status === "ready";
}

async function readCachedSession(key: string): Promise<CachedSession | null> {
  if (!isCacheReady()) return null;
  try {
    const raw = await redis.get(key);
    if (!raw) return null;
    const session = JSON.parse(raw) as Partial<CachedSession>;
    // Entries cached before createdAt existed are treated as a cache miss.
    return typeof session.createdAt === "number" &&
      session.deletionScheduledAt !== undefined
      ? (session as CachedSession)
      : null;
  } catch (err) {
    logger.warn({ err }, "Session cache read failed");
    return null;
  }
}

async function writeCachedSession(
  key: string,
  session: CachedSession,
): Promise<void> {
  const ttl = Math.min(
    AUTH_REDIS_TTL_SECONDS.sessionCache,
    Math.floor((session.expiresAt - Date.now()) / 1000),
  );
  if (ttl <= 0 || !isCacheReady()) return;
  try {
    await redis.set(key, JSON.stringify(session), "EX", ttl);
  } catch (err) {
    logger.warn({ err }, "Session cache write failed");
  }
}

async function deleteCachedSessions(tokenHashes: string[]): Promise<void> {
  if (tokenHashes.length === 0) return;
  try {
    await redis.del(...tokenHashes.map((hash) => authRedisKeys.session(hash)));
  } catch (err) {
    logger.error(
      { err },
      "Session cache delete failed: revoked sessions may live up to the cache TTL",
    );
  }
}

export function forgetCachedSession(tokenHash: string): Promise<void> {
  return deleteCachedSessions([tokenHash]);
}

export async function forgetUserCachedSessions(userId: string): Promise<void> {
  const rows = await prisma.session.findMany({
    where: { userId, revokedAt: null },
    select: { tokenHash: true },
  });
  await deleteCachedSessions(rows.map((row) => row.tokenHash));
}

async function loadSession(tokenHash: string): Promise<CachedSession | null> {
  const row = await prisma.session.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      userId: true,
      deviceId: true,
      kind: true,
      twoFactorVerifiedAt: true,
      expiresAt: true,
      absoluteExpiresAt: true,
      revokedAt: true,
      createdAt: true,
      user: { select: { role: true, status: true, deletionScheduledAt: true } },
      device: { select: { status: true } },
    },
  });

  if (!row || row.revokedAt || row.device.status === DeviceStatus.revoked) {
    return null;
  }

  return {
    sessionId: row.id,
    userId: row.userId,
    deviceId: row.deviceId,
    role: row.user.role,
    userStatus: row.user.status,
    kind: row.kind,
    twoFactorVerifiedAt: row.twoFactorVerifiedAt?.getTime() ?? null,
    expiresAt: row.expiresAt.getTime(),
    absoluteExpiresAt: row.absoluteExpiresAt.getTime(),
    createdAt: row.createdAt.getTime(),
    deletionScheduledAt: row.user.deletionScheduledAt?.getTime() ?? null,
  };
}

export async function resolveSession(
  token: string,
  expectedKind: SessionKind,
): Promise<CachedSession | null> {
  if (!token.startsWith(TOKEN_PREFIX) || token.length > TOKEN_MAX_LENGTH) {
    return null;
  }

  const tokenHash = hashSessionToken(token);
  const cacheKey = authRedisKeys.session(tokenHash);
  const cached = await readCachedSession(cacheKey);
  const session = cached ?? (await loadSession(tokenHash));
  if (!session) return null;

  const now = Date.now();
  if (
    session.kind !== expectedKind ||
    session.userStatus !== UserStatus.active ||
    session.expiresAt <= now ||
    session.absoluteExpiresAt <= now
  ) {
    return null;
  }

  if (!cached) await writeCachedSession(cacheKey, session);
  return session;
}

export async function touchSession(session: CachedSession): Promise<void> {
  let acquired: "OK" | null;
  try {
    acquired = await redis.set(
      authRedisKeys.sessionTouch(session.sessionId),
      "1",
      "EX",
      AUTH_REDIS_TTL_SECONDS.sessionTouch,
      "NX",
    );
  } catch {
    return;
  }

  if (acquired !== "OK") return;

  const now = Date.now();
  const expiresAt = computeExpiresAt(
    session.kind,
    session.role,
    now,
    new Date(session.absoluteExpiresAt),
  );

  await Promise.all([
    prisma.session.updateMany({
      where: { id: session.sessionId, revokedAt: null },
      data: { lastActiveAt: new Date(now), expiresAt },
    }),
    prisma.device.updateMany({
      where: { id: session.deviceId },
      data: { lastSeenAt: new Date(now) },
    }),
  ]);
}

async function revokeWhere(
  where: Prisma.SessionWhereInput,
  reason: SessionRevokeReason,
): Promise<number> {
  const targets = await prisma.session.findMany({
    where: { ...where, revokedAt: null },
    select: { id: true, tokenHash: true },
  });
  if (targets.length === 0) return 0;

  const { count } = await prisma.session.updateMany({
    where: { id: { in: targets.map((t) => t.id) }, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: reason },
  });

  await deleteCachedSessions(targets.map((t) => t.tokenHash));
  disconnectSessions(targets.map((t) => t.id));
  return count;
}

export function revokeSession(
  sessionId: string,
  reason: SessionRevokeReason,
): Promise<number> {
  return revokeWhere({ id: sessionId }, reason);
}

export function revokeUserSessions(
  userId: string,
  reason: SessionRevokeReason,
  options: { exceptSessionId?: string } = {},
): Promise<number> {
  return revokeWhere(
    {
      userId,
      ...(options.exceptSessionId
        ? { id: { not: options.exceptSessionId } }
        : {}),
    },
    reason,
  );
}

export function revokeDeviceSessions(
  deviceId: string,
  reason: SessionRevokeReason,
): Promise<number> {
  return revokeWhere({ deviceId }, reason);
}

/**
 * Sets twoFactorVerifiedAt and returns the session's tokenHash. Inside a
 * transaction, call forgetCachedSession(tokenHash) once it has committed.
 */
export async function setSessionTwoFactorVerified(
  sessionId: string,
  db: Prisma.TransactionClient = prisma,
): Promise<string> {
  const session = await db.session.update({
    where: { id: sessionId },
    data: { twoFactorVerifiedAt: new Date() },
    select: { tokenHash: true },
  });
  return session.tokenHash;
}

export async function markSessionTwoFactorVerified(
  sessionId: string,
): Promise<void> {
  const tokenHash = await setSessionTwoFactorVerified(sessionId);
  await forgetCachedSession(tokenHash);
}

export function isTwoFactorSatisfied(session: CachedSession): boolean {
  return (
    !TWO_FACTOR_REQUIRED_ROLES.has(session.role) ||
    session.twoFactorVerifiedAt !== null
  );
}
