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
import { DeviceStatus } from "../generated/prisma/enums.ts";
import { logger } from "./logger.ts";
import { prisma } from "./prisma.ts";
import { closeRedisConnection, redis, waitForRedis } from "./redis.ts";

const SESSION_INVALID = "SESSION_INVALID";
const PENDING_INVALID = "TWO_FACTOR_PENDING_INVALID";

export const realtimeRooms = {
  user: (userId: string) => `user:${userId}`,
  trusted: (userId: string) => `trusted:${userId}`,
  session: (sessionId: string) => `session:${sessionId}`,
  approval: (requestId: string) => `approval:${requestId}`,
} as const;

let io: Server | null = null;
let adapterClients: Redis[] = [];

function stringField(source: unknown, key: string): string | null {
  if (typeof source !== "object" || source === null) return null;
  const value = (source as Record<string, unknown>)[key];
  return typeof value === "string" && value !== "" ? value : null;
}

/** Returns null on success, or the error message sent to the client. */
async function authenticateSocket(socket: Socket): Promise<string | null> {
  const pendingToken = stringField(socket.handshake.auth, "pendingToken");
  if (pendingToken) {
    const record = await readPendingTwoFactor(pendingToken);
    if (!record?.approvalRequestId) return PENDING_INVALID;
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
  return null;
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

export function emitToApproval(
  requestId: string,
  event: string,
  data: unknown,
): void {
  emitTo(realtimeRooms.approval(requestId), event, data);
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
