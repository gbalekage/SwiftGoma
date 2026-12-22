import type { Server as HttpServer } from "node:http";
import { createAdapter } from "@socket.io/redis-adapter";
import type { Redis } from "ioredis";
import { Server, type Socket } from "socket.io";
import { env } from "../config/env.ts";
import { CLIENT_ALLOWED_ROLES } from "../features/auth/config/auth-policy.ts";
import type { AuthClient } from "../features/auth/types.ts";
import { extractSessionTokenFromHeaders } from "../features/auth/utils/cookies.ts";
import { readPendingTwoFactor } from "../features/auth/utils/pending-two-factor.ts";
import {
  isTwoFactorSatisfied,
  resolveSession,
} from "../features/auth/utils/session.ts";
import { DeviceStatus, UserStatus } from "../generated/prisma/enums.ts";
import { logger } from "./logger.ts";
import { prisma } from "./prisma.ts";
import { closeRedisConnection, redis, waitForRedis } from "./redis.ts";

const SESSION_INVALID = "SESSION_INVALID";
const PENDING_INVALID = "TWO_FACTOR_PENDING_INVALID";
const SESSION_RECHECK_MS = 5 * 60 * 1000;
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

export const realtimeRooms = {
  user: (userId: string) => `user:${userId}`,
  trusted: (userId: string) => `trusted:${userId}`,
  session: (sessionId: string) => `session:${sessionId}`,
  approval: (requestId: string) => `approval:${requestId}`,
} as const;

interface SocketWatchData {
  sessionId?: string;
  absoluteExpiresAt?: number;
  approvalExpiresAt?: number;
}

let io: Server | null = null;
let adapterClients: Redis[] = [];

function stringField(source: unknown, key: string): string | null {
  if (typeof source !== "object" || source === null) return null;
  const value = (source as Record<string, unknown>)[key];
  return typeof value === "string" && value !== "" ? value : null;
}

/** Returns null on success, or the error message sent to the client. */
async function authenticateSocket(socket: Socket): Promise<string | null> {
  const data = socket.data as SocketWatchData;

  const pendingToken = stringField(socket.handshake.auth, "pendingToken");
  if (pendingToken) {
    const record = await readPendingTwoFactor(pendingToken);
    if (!record?.approvalRequestId) return PENDING_INVALID;
    const request = await prisma.deviceApprovalRequest.findUnique({
      where: { id: record.approvalRequestId },
      select: { expiresAt: true },
    });
    if (!request) return PENDING_INVALID;
    data.approvalExpiresAt = request.expiresAt.getTime();
    await socket.join(realtimeRooms.approval(record.approvalRequestId));
    return null;
  }

  const headers = socket.handshake.headers;
  const extracted = extractSessionTokenFromHeaders(
    {
      origin: headers.origin ?? null,
      cookie: headers.cookie ?? null,
      authorization: headers.authorization ?? null,
    },
    stringField(socket.handshake.auth, "token"),
  );
  if (!extracted) return SESSION_INVALID;

  const session = await resolveSession(extracted.token, extracted.kind);
  if (!session) return SESSION_INVALID;

  const client: AuthClient = extracted.client ?? "mobile";
  if (
    !CLIENT_ALLOWED_ROLES[client].has(session.role) ||
    !isTwoFactorSatisfied(session)
  ) {
    return SESSION_INVALID;
  }

  const device = await prisma.device.findUnique({
    where: { id: session.deviceId },
    select: { status: true },
  });
  const rooms = [
    realtimeRooms.user(session.userId),
    realtimeRooms.session(session.sessionId),
  ];
  if (device?.status === DeviceStatus.trusted) {
    rooms.push(realtimeRooms.trusted(session.userId));
  }
  await socket.join(rooms);
  data.sessionId = session.sessionId;
  data.absoluteExpiresAt = session.absoluteExpiresAt;
  return null;
}

/**
 * Disconnects the socket at `at`. Delays past the setTimeout limit are re-armed
 * instead of firing early. Returns a function that cancels the timer.
 */
function disconnectAt(socket: Socket, at: number): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const arm = (): void => {
    const delay = at - Date.now();
    if (delay <= 0) {
      socket.disconnect(true);
      return;
    }
    timer = setTimeout(arm, Math.min(delay, MAX_TIMEOUT_MS));
    timer.unref();
  };
  arm();
  return () => clearTimeout(timer);
}

async function isSessionStillValid(sessionId: string): Promise<boolean> {
  const now = new Date();
  const row = await prisma.session.findFirst({
    where: {
      id: sessionId,
      revokedAt: null,
      expiresAt: { gt: now },
      absoluteExpiresAt: { gt: now },
      user: { status: UserStatus.active },
      device: { status: { not: DeviceStatus.revoked } },
    },
    select: { id: true },
  });
  return row !== null;
}

function watchSocket(socket: Socket): void {
  const data = socket.data as SocketWatchData;
  const cleanups: Array<() => void> = [];

  if (typeof data.approvalExpiresAt === "number") {
    cleanups.push(disconnectAt(socket, data.approvalExpiresAt));
  }

  const { sessionId, absoluteExpiresAt } = data;
  if (typeof sessionId === "string" && typeof absoluteExpiresAt === "number") {
    cleanups.push(disconnectAt(socket, absoluteExpiresAt));

    const interval = setInterval(() => {
      isSessionStillValid(sessionId).then(
        (valid) => {
          if (!valid) socket.disconnect(true);
        },
        (err: unknown) => {
          logger.warn({ err }, "Socket session check failed");
        },
      );
    }, SESSION_RECHECK_MS);
    interval.unref();
    cleanups.push(() => clearInterval(interval));
  }

  socket.on("disconnect", () => {
    for (const cleanup of cleanups) cleanup();
  });
}

function duplicateRedis(name: string): Redis {
  const client = redis.duplicate({ connectionName: `swiftgoma-${name}` });
  client.on("error", (err: Error) => {
    logger.error({ err, redis: name }, "Redis error");
  });
  return client;
}

export async function initRealtime(httpServer: HttpServer): Promise<void> {
  if (io) return;

  const pubClient = duplicateRedis("realtime-pub");
  const subClient = duplicateRedis("realtime-sub");
  await Promise.all([waitForRedis(pubClient), waitForRedis(subClient)]);

  const server = new Server(httpServer, {
    cors: { origin: env.CORS_ORIGINS, credentials: true },
    serveClient: false,
    adapter: createAdapter(pubClient, subClient),
  });

  server.use((socket, next) => {
    authenticateSocket(socket).then(
      (error) => next(error ? new Error(error) : undefined),
      (err: unknown) => {
        logger.warn({ err }, "Socket authentication failed");
        next(new Error(SESSION_INVALID));
      },
    );
  });

  // No client events are handled in this phase: the socket only notifies.
  server.on("connection", watchSocket);

  io = server;
  adapterClients = [pubClient, subClient];
  logger.info("Realtime (Socket.IO) ready");
}

/** Closes Socket.IO, the HTTP server it is attached to, and its Redis clients. */
export async function closeRealtime(): Promise<boolean> {
  if (!io) return false;
  const server = io;
  const clients = adapterClients;
  io = null;
  adapterClients = [];
  await new Promise<void>((resolve) => {
    void server.close(() => resolve());
  });
  await Promise.all(clients.map((client) => closeRedisConnection(client)));
  return true;
}

function emitTo(room: string, event: string, data: unknown): void {
  if (!io) return;
  try {
    io.to(room).emit(event, data);
  } catch (err) {
    logger.warn({ err, event }, "Realtime emit failed");
  }
}

export function emitToTrustedDevices(
  userId: string,
  event: string,
  data: unknown,
): void {
  emitTo(realtimeRooms.trusted(userId), event, data);
}

export function emitToUser(userId: string, event: string, data: unknown): void {
  emitTo(realtimeRooms.user(userId), event, data);
}

/**
 * Sends the final decision to the waiting device, then closes its sockets:
 * nothing more will be said in this room once the request is decided.
 */
export function emitToApproval(
  requestId: string,
  event: string,
  data: unknown,
): void {
  emitTo(realtimeRooms.approval(requestId), event, data);
  if (!io) return;
  try {
    io.in(realtimeRooms.approval(requestId)).disconnectSockets(true);
  } catch (err) {
    logger.warn({ err }, "Realtime disconnect failed");
  }
}

export function disconnectSessions(sessionIds: readonly string[]): void {
  if (!io || sessionIds.length === 0) return;
  try {
    io.in(sessionIds.map(realtimeRooms.session)).disconnectSockets(true);
  } catch (err) {
    logger.warn({ err }, "Realtime disconnect failed");
  }
}

/** A session whose device just became trusted starts receiving approval requests. */
export function joinTrustedRoom(sessionId: string, userId: string): void {
  if (!io) return;
  try {
    io.in(realtimeRooms.session(sessionId)).socketsJoin(
      realtimeRooms.trusted(userId),
    );
  } catch (err) {
    logger.warn({ err }, "Realtime room join failed");
  }
}

/** Sessions whose device is no longer trusted stop receiving approval requests. */
export function leaveTrustedRoom(
  sessionIds: readonly string[],
  userId: string,
): void {
  if (!io || sessionIds.length === 0) return;
  try {
    io.in(sessionIds.map(realtimeRooms.session)).socketsLeave(
      realtimeRooms.trusted(userId),
    );
  } catch (err) {
    logger.warn({ err }, "Realtime room leave failed");
  }
}
