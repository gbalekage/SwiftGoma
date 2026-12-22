import type { Prisma } from "../../../generated/prisma/client.ts";
import {
  DeviceStatus,
  TwoFactorMethod,
  type DevicePlatform,
} from "../../../generated/prisma/enums.ts";
import { prisma } from "../../../lib/prisma.ts";
import type { AuthContext } from "../types.ts";
import { recordAuthEvent } from "../utils/auth-events.ts";
import { revokeDevice } from "../utils/device.ts";
import {
  deviceIsCurrent,
  deviceNotFound,
  lastTrustedDevice,
} from "../utils/device-errors.ts";
import { assertRecentAuth } from "../utils/recent-auth.ts";
import type { RequestMeta } from "../utils/request-context.ts";
import {
  getEmailRecipient,
  queueSecurityEmail,
} from "../utils/security-email.ts";
import { expirePendingApprovals } from "./device-approval.ts";

export interface DeviceListItem {
  id: string;
  name: string | null;
  platform: DevicePlatform;
  status: DeviceStatus;
  trustedAt: Date | null;
  lastSeenAt: Date | null;
  createdAt: Date;
  current: boolean;
  activeSessions: number;
}

async function findDeviceItems(
  auth: AuthContext,
  where: Prisma.DeviceWhereInput,
): Promise<DeviceListItem[]> {
  const now = new Date();
  const rows = await prisma.device.findMany({
    where: {
      ...where,
      userId: auth.userId,
      status: { not: DeviceStatus.revoked },
    },
    select: {
      id: true,
      name: true,
      platform: true,
      status: true,
      trustedAt: true,
      lastSeenAt: true,
      createdAt: true,
      _count: {
        select: {
          sessions: { where: { revokedAt: null, expiresAt: { gt: now } } },
        },
      },
    },
    orderBy: [
      { lastSeenAt: { sort: "desc", nulls: "last" } },
      { createdAt: "desc" },
    ],
  });

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    platform: row.platform,
    status: row.status,
    trustedAt: row.trustedAt,
    lastSeenAt: row.lastSeenAt,
    createdAt: row.createdAt,
    current: row.id === auth.deviceId,
    activeSessions: row._count.sessions,
  }));
}

export function listDevices(auth: AuthContext): Promise<DeviceListItem[]> {
  return findDeviceItems(auth, {});
}

export async function renameDevice(
  auth: AuthContext,
  id: string,
  name: string,
  meta: RequestMeta,
): Promise<DeviceListItem> {
  const { count } = await prisma.device.updateMany({
    where: { id, userId: auth.userId, status: { not: DeviceStatus.revoked } },
    data: { name },
  });
  if (count === 0) throw deviceNotFound();

  const [device] = await findDeviceItems(auth, { id });
  if (!device) throw deviceNotFound();

  await recordAuthEvent({
    type: "device.renamed",
    userId: auth.userId,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { targetDeviceId: id },
  });
  return device;
}

export async function removeDevice(
  auth: AuthContext,
  id: string,
  meta: RequestMeta,
): Promise<void> {
  await assertRecentAuth(auth);

  const device = await prisma.device.findFirst({
    where: { id, userId: auth.userId, status: { not: DeviceStatus.revoked } },
    select: { id: true, name: true, platform: true, status: true },
  });
  if (!device) throw deviceNotFound();
  if (device.id === auth.deviceId) throw deviceIsCurrent();

  if (device.status === DeviceStatus.trusted) {
    const user = await prisma.user.findUnique({
      where: { id: auth.userId },
      select: { twoFactorMethod: true },
    });
    if (user?.twoFactorMethod === TwoFactorMethod.device_approval) {
      const trustedCount = await prisma.device.count({
        where: { userId: auth.userId, status: DeviceStatus.trusted },
      });
      if (trustedCount <= 1) throw lastTrustedDevice();
    }
  }

  await expirePendingApprovals(auth.userId, { requestingDeviceId: device.id });
  await revokeDevice(device.id);

  await recordAuthEvent({
    type: "device.revoked",
    userId: auth.userId,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { targetDeviceId: device.id, reason: "user" },
  });

  const recipient = await getEmailRecipient(auth.userId);
  if (recipient) {
    queueSecurityEmail({
      template: "device-removed",
      to: recipient.to,
      data: {
        name: recipient.name,
        deviceName: device.name,
        platform: device.platform,
      },
    });
  }
}
