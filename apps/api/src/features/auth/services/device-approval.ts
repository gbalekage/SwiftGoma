import { randomInt } from "node:crypto";
import { forbidden } from "../../../errors/app-error.ts";
import type { Prisma } from "../../../generated/prisma/client.ts";
import {
  DeviceApprovalStatus,
  DeviceStatus,
  DeviceTrustMethod,
  SessionKind,
  type DevicePlatform,
} from "../../../generated/prisma/enums.ts";
import { prisma } from "../../../lib/prisma.ts";
import {
  emitToApproval,
  emitToTrustedDevices,
  emitToUser,
} from "../../../lib/realtime.ts";
import { PUBLIC_USER_SELECT } from "../../users/types.ts";
import {
  DEVICE_APPROVAL_POLICY,
  DEVICE_APPROVAL_ROLES,
  DEVICE_APPROVAL_TTL_SECONDS,
} from "../config/auth-policy.ts";
import type { AuthContext } from "../types.ts";
import { canUseApp } from "../utils/access.ts";
import { recordAuthEvent } from "../utils/auth-events.ts";
import { markDeviceTrusted } from "../utils/device.ts";
import {
  deviceApprovalCodeMismatch,
  deviceApprovalNotAvailable,
  deviceApprovalNotFound,
  deviceNotTrusted,
} from "../utils/device-errors.ts";
import {
  consumePendingTwoFactor,
  readPendingTwoFactor,
} from "../utils/pending-two-factor.ts";
import type {
  AuthRequestContext,
  RequestMeta,
} from "../utils/request-context.ts";
import { queueSecurityEmail } from "../utils/security-email.ts";
import { createSession } from "../utils/session.ts";
import {
  twoFactorClientMismatch,
  twoFactorFactorNotAllowed,
  twoFactorPendingInvalid,
} from "../utils/two-factor-errors.ts";
import type { SignInResult } from "./sign-in.ts";

export const DEVICE_APPROVAL_EVENTS = {
  requested: "device_approval:requested",
  resolved: "device_approval:resolved",
  decided: "device_approval:decided",
} as const;

type FinalStatus = "approved" | "denied" | "expired";

export interface CreatedApprovalRequest {
  id: string;
  matchCode: number;
  createdAt: Date;
  expiresAt: Date;
}

export interface PendingApprovalItem {
  id: string;
  requestingDevice: { name: string | null; platform: DevicePlatform };
  ip: string | null;
  userAgent: string | null;
  createdAt: Date;
  expiresAt: Date;
}

export type ApprovalStatusResult =
  | { status: "pending"; expiresInSeconds: number }
  | { status: "denied" | "expired" }
  | { status: "approved"; result: SignInResult };

function sessionKindFor(ctx: AuthRequestContext): SessionKind {
  return ctx.client === "mobile"
    ? SessionKind.mobile_bearer
    : SessionKind.web_cookie;
}

function notifyResolved(
  userId: string,
  requestId: string,
  status: FinalStatus,
): void {
  emitToApproval(requestId, DEVICE_APPROVAL_EVENTS.decided, { status });
  emitToUser(userId, DEVICE_APPROVAL_EVENTS.resolved, {
    id: requestId,
    status,
  });
}

export function assertDeviceApprovalAvailable(
  auth: Pick<AuthContext, "role" | "client">,
): void {
  if (auth.client !== "mobile" || !DEVICE_APPROVAL_ROLES.has(auth.role)) {
    throw deviceApprovalNotAvailable();
  }
}

export async function expirePendingApprovals(
  userId: string,
  where: Prisma.DeviceApprovalRequestWhereInput,
): Promise<void> {
  const rows = await prisma.deviceApprovalRequest.findMany({
    where: { ...where, userId, status: DeviceApprovalStatus.pending },
    select: { id: true },
  });
  if (rows.length === 0) return;
  const ids = rows.map((row) => row.id);
  await prisma.deviceApprovalRequest.updateMany({
    where: { id: { in: ids }, status: DeviceApprovalStatus.pending },
    data: { status: DeviceApprovalStatus.expired },
  });
  for (const id of ids) notifyResolved(userId, id, "expired");
}

export async function createApprovalRequest(
  userId: string,
  requestingDeviceId: string,
  ctx: AuthRequestContext,
): Promise<CreatedApprovalRequest> {
  await expirePendingApprovals(userId, { requestingDeviceId });

  const matchCode = randomInt(
    DEVICE_APPROVAL_POLICY.matchCodeMin,
    DEVICE_APPROVAL_POLICY.matchCodeMax + 1,
  );
  const request = await prisma.deviceApprovalRequest.create({
    data: {
      userId,
      requestingDeviceId,
      expiresAt: new Date(Date.now() + DEVICE_APPROVAL_TTL_SECONDS * 1000),
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      matchCode,
    },
    select: { id: true, createdAt: true, expiresAt: true },
  });
  return { ...request, matchCode };
}

export async function announceApprovalRequest(params: {
  user: { id: string; email: string; name: string | null };
  deviceId: string;
  device: { platform: DevicePlatform; name: string | null };
  request: CreatedApprovalRequest;
  ctx: AuthRequestContext;
}): Promise<void> {
  const { user, deviceId, device, request, ctx } = params;

  await recordAuthEvent({
    type: "device_approval.requested",
    userId: user.id,
    deviceId,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    metadata: { requestId: request.id, client: ctx.client },
  });

  queueSecurityEmail({
    template: "device-approval-requested",
    to: user.email,
    data: {
      name: user.name ?? user.email,
      platform: device.platform,
      deviceName: device.name,
      expiresInMinutes: Math.round(DEVICE_APPROVAL_TTL_SECONDS / 60),
    },
  });

  emitToTrustedDevices(user.id, DEVICE_APPROVAL_EVENTS.requested, {
    id: request.id,
    requestingDevice: { name: device.name, platform: device.platform },
    ip: ctx.ip,
    createdAt: request.createdAt.toISOString(),
    expiresAt: request.expiresAt.toISOString(),
  });
}

export async function getApprovalStatus(
  pendingToken: string,
  ctx: AuthRequestContext,
): Promise<ApprovalStatusResult> {
  const record = await readPendingTwoFactor(pendingToken);
  if (!record) throw twoFactorPendingInvalid();
  if (sessionKindFor(ctx) !== record.sessionKind) {
    throw twoFactorClientMismatch();
  }
  if (
    !record.approvalRequestId ||
    !record.allowedFactors.includes("device_approval")
  ) {
    throw twoFactorFactorNotAllowed();
  }
  const requestId = record.approvalRequestId;

  const request = await prisma.deviceApprovalRequest.findFirst({
    where: {
      id: requestId,
      userId: record.userId,
      requestingDeviceId: record.deviceId,
    },
    select: { status: true, expiresAt: true, decidedByDeviceId: true },
  });
  if (!request) {
    await consumePendingTwoFactor(pendingToken);
    throw twoFactorPendingInvalid();
  }

  const now = Date.now();

  if (request.status === DeviceApprovalStatus.pending) {
    if (request.expiresAt.getTime() > now) {
      return {
        status: "pending",
        expiresInSeconds: Math.ceil((request.expiresAt.getTime() - now) / 1000),
      };
    }
    const { count } = await prisma.deviceApprovalRequest.updateMany({
      where: {
        id: requestId,
        status: DeviceApprovalStatus.pending,
        expiresAt: { lte: new Date(now) },
      },
      data: { status: DeviceApprovalStatus.expired },
    });
    if (count === 0) return getApprovalStatus(pendingToken, ctx);
    await recordAuthEvent({
      type: "device_approval.expired",
      userId: record.userId,
      deviceId: record.deviceId,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      metadata: { requestId },
    });
    notifyResolved(record.userId, requestId, "expired");
    await consumePendingTwoFactor(pendingToken);
    return { status: "expired" };
  }

  if (
    request.status === DeviceApprovalStatus.expired ||
    request.status === DeviceApprovalStatus.denied
  ) {
    await consumePendingTwoFactor(pendingToken);
    return { status: request.status };
  }

  // approved
  const user = await prisma.user.findUnique({
    where: { id: record.userId },
    select: PUBLIC_USER_SELECT,
  });
  if (!user || !user.twoFactorEnabled) throw twoFactorPendingInvalid();
  if (!canUseApp(user, ctx)) {
    throw forbidden(
      "This account cannot use this app",
      "ROLE_NOT_ALLOWED_ON_CLIENT",
    );
  }

  const consumed = await consumePendingTwoFactor(pendingToken);
  if (!consumed) throw twoFactorPendingInvalid();

  const lastLoginAt = new Date();
  const session = await prisma.$transaction(async (tx) => {
    const device = await tx.device.findUnique({
      where: { id: consumed.deviceId },
      select: { status: true },
    });
    if (!device || device.status === DeviceStatus.revoked) {
      throw twoFactorPendingInvalid();
    }
    const created = await createSession(
      {
        userId: user.id,
        role: user.role,
        deviceId: consumed.deviceId,
        kind: consumed.sessionKind,
        authMethod: consumed.primaryMethod,
        twoFactorVerified: true,
        ip: ctx.ip,
        userAgent: ctx.userAgent,
      },
      tx,
    );
    await markDeviceTrusted(
      consumed.deviceId,
      DeviceTrustMethod.device_approval,
      request.decidedByDeviceId,
      tx,
    );
    await tx.user.update({ where: { id: user.id }, data: { lastLoginAt } });
    return created;
  });

  const eventBase = {
    userId: user.id,
    deviceId: consumed.deviceId,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  };
  await recordAuthEvent({
    ...eventBase,
    type: "two_factor.succeeded",
    metadata: { method: "device_approval", client: ctx.client },
  });
  await recordAuthEvent({
    ...eventBase,
    type: "login.succeeded",
    method: consumed.primaryMethod,
    metadata: {
      flow: "device-approval",
      client: ctx.client,
      secondFactor: "device_approval",
    },
  });
  await recordAuthEvent({
    ...eventBase,
    type: "device.trusted",
    metadata: {
      method: "device_approval",
      requestId,
      trustedByDeviceId: request.decidedByDeviceId,
    },
  });

  return {
    status: "approved",
    result: {
      status: "authenticated",
      kind: consumed.sessionKind,
      user: { ...user, lastLoginAt },
      session,
      twoFactorSetupRequired: false,
      deviceKey: null,
    },
  };
}

export async function listPendingApprovals(
  auth: AuthContext,
): Promise<PendingApprovalItem[]> {
  assertDeviceApprovalAvailable(auth);
  return prisma.deviceApprovalRequest.findMany({
    where: {
      userId: auth.userId,
      status: DeviceApprovalStatus.pending,
      expiresAt: { gt: new Date() },
    },
    select: {
      id: true,
      requestingDevice: { select: { name: true, platform: true } },
      ip: true,
      userAgent: true,
      createdAt: true,
      expiresAt: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

async function loadDecidableRequest(
  auth: AuthContext,
  id: string,
): Promise<{ id: string; matchCode: number; requestingDeviceId: string }> {
  assertDeviceApprovalAvailable(auth);

  const device = await prisma.device.findUnique({
    where: { id: auth.deviceId },
    select: { status: true },
  });
  if (device?.status !== DeviceStatus.trusted) throw deviceNotTrusted();

  const request = await prisma.deviceApprovalRequest.findFirst({
    where: {
      id,
      userId: auth.userId,
      status: DeviceApprovalStatus.pending,
      expiresAt: { gt: new Date() },
      requestingDeviceId: { not: auth.deviceId },
    },
    select: { id: true, matchCode: true, requestingDeviceId: true },
  });
  if (!request) throw deviceApprovalNotFound();
  return request;
}

async function decide(
  auth: AuthContext,
  requestId: string,
  status:
    | typeof DeviceApprovalStatus.approved
    | typeof DeviceApprovalStatus.denied,
): Promise<boolean> {
  const { count } = await prisma.deviceApprovalRequest.updateMany({
    where: {
      id: requestId,
      userId: auth.userId,
      status: DeviceApprovalStatus.pending,
      expiresAt: { gt: new Date() },
    },
    data: { status, decidedAt: new Date(), decidedByDeviceId: auth.deviceId },
  });
  return count === 1;
}

function recordDecision(
  auth: AuthContext,
  meta: RequestMeta,
  type: "device_approval.approved" | "device_approval.denied",
  request: { id: string; requestingDeviceId: string },
  extra: Prisma.InputJsonObject = {},
): Promise<void> {
  return recordAuthEvent({
    type,
    userId: auth.userId,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: {
      requestId: request.id,
      requestingDeviceId: request.requestingDeviceId,
      ...extra,
    },
  });
}

export async function approveRequest(
  auth: AuthContext,
  id: string,
  matchCode: number,
  meta: RequestMeta,
): Promise<void> {
  const request = await loadDecidableRequest(auth, id);

  if (request.matchCode !== matchCode) {
    if (await decide(auth, request.id, DeviceApprovalStatus.denied)) {
      await recordDecision(auth, meta, "device_approval.denied", request, {
        reason: "match_failed",
      });
      notifyResolved(auth.userId, request.id, "denied");
    }
    throw deviceApprovalCodeMismatch();
  }

  if (!(await decide(auth, request.id, DeviceApprovalStatus.approved))) {
    throw deviceApprovalNotFound();
  }
  await recordDecision(auth, meta, "device_approval.approved", request);
  notifyResolved(auth.userId, request.id, "approved");
}

export async function denyRequest(
  auth: AuthContext,
  id: string,
  meta: RequestMeta,
): Promise<void> {
  const request = await loadDecidableRequest(auth, id);
  if (!(await decide(auth, request.id, DeviceApprovalStatus.denied))) {
    throw deviceApprovalNotFound();
  }
  await recordDecision(auth, meta, "device_approval.denied", request, {
    reason: "user",
  });
  notifyResolved(auth.userId, request.id, "denied");
}
