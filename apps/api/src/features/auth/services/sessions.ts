import type {
  AuthMethod,
  DevicePlatform,
  SessionKind,
} from "../../../generated/prisma/enums.ts";
import { prisma } from "../../../lib/prisma.ts";
import type { AuthContext } from "../types.ts";
import { recordAuthEvent } from "../utils/auth-events.ts";
import { sessionIsCurrent, sessionNotFound } from "../utils/device-errors.ts";
import type { RequestMeta } from "../utils/request-context.ts";
import {
  getEmailRecipient,
  queueSecurityEmail,
} from "../utils/security-email.ts";
import { revokeSession, revokeUserSessions } from "../utils/session.ts";

export interface SessionListItem {
  id: string;
  kind: SessionKind;
  authMethod: AuthMethod;
  current: boolean;
  device: { id: string; name: string | null; platform: DevicePlatform };
  ip: string | null;
  userAgent: string | null;
  createdAt: Date;
  lastActiveAt: Date;
  expiresAt: Date;
}

type RevokeScope = "others" | "all";

async function notifySessionsRevoked(
  userId: string,
  variant: RevokeScope,
  count: number,
): Promise<void> {
  if (count === 0) return;
  const recipient = await getEmailRecipient(userId);
  if (!recipient) return;
  queueSecurityEmail({
    template: "sessions-revoked",
    to: recipient.to,
    data: { name: recipient.name, variant, count },
  });
}

export async function listSessions(
  auth: AuthContext,
): Promise<SessionListItem[]> {
  const rows = await prisma.session.findMany({
    where: {
      userId: auth.userId,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: {
      id: true,
      kind: true,
      authMethod: true,
      ip: true,
      userAgent: true,
      createdAt: true,
      lastActiveAt: true,
      expiresAt: true,
      device: { select: { id: true, name: true, platform: true } },
    },
    orderBy: { lastActiveAt: "desc" },
  });

  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    authMethod: row.authMethod,
    current: row.id === auth.sessionId,
    device: row.device,
    ip: row.ip,
    userAgent: row.userAgent,
    createdAt: row.createdAt,
    lastActiveAt: row.lastActiveAt,
    expiresAt: row.expiresAt,
  }));
}

export async function revokeOneSession(
  auth: AuthContext,
  id: string,
  meta: RequestMeta,
): Promise<void> {
  const target = await prisma.session.findFirst({
    where: { id, userId: auth.userId, revokedAt: null },
    select: { id: true, deviceId: true },
  });
  if (!target) throw sessionNotFound();
  if (target.id === auth.sessionId) throw sessionIsCurrent();

  const count = await revokeSession(target.id, "logout");
  if (count === 0) throw sessionNotFound();

  await recordAuthEvent({
    type: "session.revoked",
    userId: auth.userId,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: {
      scope: "one",
      sessionId: target.id,
      targetDeviceId: target.deviceId,
      client: auth.client,
    },
  });
}

export async function revokeOtherSessions(
  auth: AuthContext,
  meta: RequestMeta,
): Promise<{ revoked: number }> {
  const count = await revokeUserSessions(auth.userId, "logout_all", {
    exceptSessionId: auth.sessionId,
  });

  await recordAuthEvent({
    type: "session.revoked",
    userId: auth.userId,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { scope: "others", count, client: auth.client },
  });
  await notifySessionsRevoked(auth.userId, "others", count);

  return { revoked: count };
}

export async function revokeAllSessions(
  auth: AuthContext,
  meta: RequestMeta,
): Promise<{ revoked: number }> {
  const count = await revokeUserSessions(auth.userId, "logout_all");

  await recordAuthEvent({
    type: "session.revoked",
    userId: auth.userId,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { scope: "all", count, client: auth.client },
  });
  await notifySessionsRevoked(auth.userId, "all", count);

  return { revoked: count };
}
