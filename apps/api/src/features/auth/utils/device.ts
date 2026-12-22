import type { Prisma } from "../../../generated/prisma/client.ts";
import {
  DeviceStatus,
  type DevicePlatform,
  type DeviceTrustMethod,
} from "../../../generated/prisma/enums.ts";
import { prisma } from "../../../lib/prisma.ts";
import { generateToken, sha256Hex } from "./crypto.ts";
import { revokeDeviceSessions } from "./session.ts";

const DEVICE_KEY_PREFIX = "sgd_";
const DEVICE_KEY_MAX_LENGTH = 128;

export interface ResolveDeviceInput {
  userId: string;
  platform: DevicePlatform;
  presentedKey: string | null;
  name?: string | null;
  userAgent?: string | null;
}

export interface ResolvedDevice {
  device: {
    id: string;
    platform: DevicePlatform;
    status: DeviceStatus;
    name: string | null;
  };
  newKey: string | null;
}

function isWellFormedKey(key: string): boolean {
  return (
    key.startsWith(DEVICE_KEY_PREFIX) && key.length <= DEVICE_KEY_MAX_LENGTH
  );
}

export async function resolveDevice(
  input: ResolveDeviceInput,
): Promise<ResolvedDevice> {
  const now = new Date();

  if (input.presentedKey && isWellFormedKey(input.presentedKey)) {
    const existing = await prisma.device.findUnique({
      where: { keyHash: sha256Hex(input.presentedKey) },
      select: {
        id: true,
        userId: true,
        platform: true,
        status: true,
        name: true,
      },
    });

    if (
      existing &&
      existing.userId === input.userId &&
      existing.platform === input.platform &&
      existing.status !== DeviceStatus.revoked
    ) {
      await prisma.device.update({
        where: { id: existing.id },
        data: {
          lastSeenAt: now,
          ...(input.userAgent ? { userAgent: input.userAgent } : {}),
          ...(input.name && existing.name === null ? { name: input.name } : {}),
        },
      });
      return {
        device: {
          id: existing.id,
          platform: existing.platform,
          status: existing.status,
          name: existing.name,
        },
        newKey: null,
      };
    }
  }

  const newKey = `${DEVICE_KEY_PREFIX}${generateToken(32)}`;
  const device = await prisma.device.create({
    data: {
      userId: input.userId,
      keyHash: sha256Hex(newKey),
      platform: input.platform,
      name: input.name ?? null,
      userAgent: input.userAgent ?? null,
      lastSeenAt: now,
    },
    select: { id: true, platform: true, status: true, name: true },
  });

  return { device, newKey };
}

export async function markDeviceTrusted(
  deviceId: string,
  method: DeviceTrustMethod,
  trustedByDeviceId: string | null = null,
  db: Prisma.TransactionClient = prisma,
): Promise<void> {
  await db.device.update({
    where: { id: deviceId },
    data: {
      status: DeviceStatus.trusted,
      trustMethod: method,
      trustedAt: new Date(),
      trustedByDeviceId,
    },
  });
}

export async function revokeDevice(deviceId: string): Promise<void> {
  await prisma.device.update({
    where: { id: deviceId },
    data: {
      status: DeviceStatus.revoked,
      revokedAt: new Date(),
      pushSubscriptionId: null,
    },
  });
  await revokeDeviceSessions(deviceId, "device_revoked");
}

export async function untrustOtherDevices(
  userId: string,
  keepDeviceId: string | null,
  db: Prisma.TransactionClient = prisma,
): Promise<string[]> {
  const rows = await db.device.findMany({
    where: {
      userId,
      status: DeviceStatus.trusted,
      ...(keepDeviceId ? { id: { not: keepDeviceId } } : {}),
    },
    select: { id: true },
  });
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.id);
  await db.device.updateMany({
    where: { id: { in: ids }, status: DeviceStatus.trusted },
    data: {
      status: DeviceStatus.pending,
      trustMethod: null,
      trustedAt: null,
      trustedByDeviceId: null,
    },
  });
  return ids;
}
