import type { Prisma } from "../../../generated/prisma/client.ts";
import type {
  AuthMethod,
  DevicePlatform,
} from "../../../generated/prisma/enums.ts";
import { prisma } from "../../../lib/prisma.ts";
import type { AuthEventType } from "../types.ts";

export const SECURITY_EVENT_TYPES = [
  "login.succeeded",
  "login.failed",
  "session.logout",
  "session.revoked",
  "password.changed",
  "password.reset_requested",
  "password.reset_completed",
  "password.locked",
  "passkey.registered",
  "passkey.removed",
  "passkey.renamed",
  "oauth.linked",
  "oauth.unlinked",
  "two_factor.enabled",
  "two_factor.disabled",
  "two_factor.reset",
  "two_factor.locked",
  "recovery_codes.generated",
  "recovery_code.used",
  "device.trusted",
  "device.revoked",
  "device.renamed",
  "device_approval.approved",
  "device_approval.denied",
  "email.changed",
  "account.created",
  "account.suspended",
  "account.reactivated",
  "account.deletion_scheduled",
  "account.restored",
] as const satisfies readonly AuthEventType[];

const DETAIL_KEYS = [
  "flow",
  "client",
  "provider",
  "scope",
  "change",
  "reason",
] as const;

export const SECURITY_EVENT_SELECT = {
  id: true,
  type: true,
  method: true,
  createdAt: true,
  ip: true,
  metadata: true,
  device: { select: { name: true, platform: true } },
} as const;

interface SecurityEventRow {
  id: bigint;
  type: string;
  method: AuthMethod | null;
  createdAt: Date;
  ip: string | null;
  metadata: Prisma.JsonValue;
  device: { name: string | null; platform: DevicePlatform } | null;
}

export interface SecurityEventItem {
  id: string;
  type: string;
  method: AuthMethod | null;
  createdAt: Date;
  ip: string | null;
  device: { name: string | null; platform: DevicePlatform } | null;
  details: Record<string, Prisma.JsonValue>;
}

function pickDetails(
  metadata: Prisma.JsonValue,
): Record<string, Prisma.JsonValue> {
  if (
    typeof metadata !== "object" ||
    metadata === null ||
    Array.isArray(metadata)
  ) {
    return {};
  }
  const source = metadata as Prisma.JsonObject;
  const details: Record<string, Prisma.JsonValue> = {};
  for (const key of DETAIL_KEYS) {
    const value = source[key];
    if (value !== undefined && value !== null) details[key] = value;
  }
  return details;
}

export function toSecurityEventItem(row: SecurityEventRow): SecurityEventItem {
  return {
    id: row.id.toString(),
    type: row.type,
    method: row.method,
    createdAt: row.createdAt,
    ip: row.ip,
    device: row.device,
    details: pickDetails(row.metadata),
  };
}

export async function listSecurityEvents(
  userId: string,
  query: { cursor: bigint | null; limit: number },
): Promise<{ items: SecurityEventItem[]; nextCursor: string | null }> {
  const rows = await prisma.authEvent.findMany({
    where: {
      userId,
      type: { in: [...SECURITY_EVENT_TYPES] },
      ...(query.cursor !== null ? { id: { lt: query.cursor } } : {}),
    },
    select: SECURITY_EVENT_SELECT,
    orderBy: { id: "desc" },
    take: query.limit + 1,
  });

  const page = rows.slice(0, query.limit);
  return {
    items: page.map(toSecurityEventItem),
    nextCursor:
      rows.length > query.limit ? (page.at(-1)?.id.toString() ?? null) : null,
  };
}
