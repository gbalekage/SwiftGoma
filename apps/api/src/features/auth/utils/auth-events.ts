import type { Prisma } from "../../../generated/prisma/client.ts";
import type { AuthMethod } from "../../../generated/prisma/enums.ts";
import { logger } from "../../../lib/logger.ts";
import { prisma } from "../../../lib/prisma.ts";
import type { AuthEventType } from "../types.ts";

export interface AuthEventInput {
  type: AuthEventType;
  userId?: string | null;
  method?: AuthMethod | null;
  deviceId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  metadata?: Prisma.InputJsonObject;
}

export async function recordAuthEvent(input: AuthEventInput): Promise<void> {
  try {
    await prisma.authEvent.create({
      data: {
        type: input.type,
        userId: input.userId ?? null,
        method: input.method ?? null,
        deviceId: input.deviceId ?? null,
        ip: input.ip ?? null,
        userAgent: input.userAgent ?? null,
        metadata: input.metadata ?? {},
      },
    });
  } catch (err) {
    logger.error({ err, type: input.type }, "Failed to record auth event");
  }
}
