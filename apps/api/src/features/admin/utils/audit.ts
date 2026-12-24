import type { Prisma } from "../../../generated/prisma/client.ts";
import { prisma } from "../../../lib/prisma.ts";

export type AdminAuditAction =
  | "admin.created"
  | "two_factor.reset_by_operator"
  | "user.suspended"
  | "user.reactivated"
  | "user.deleted"
  | "user.sessions_revoked"
  | "user.avatar_removed";

export interface AdminActionInput {
  actorUserId: string | null;
  action: AdminAuditAction;
  targetType?: string | null;
  targetId?: string | null;
  reason?: string | null;
  metadata?: Prisma.InputJsonObject;
  ip?: string | null;
  userAgent?: string | null;
  sessionId?: string | null;
}

export async function recordAdminAction(
  input: AdminActionInput,
  db: Prisma.TransactionClient = prisma,
): Promise<void> {
  await db.adminAuditLog.create({
    data: {
      actorUserId: input.actorUserId,
      action: input.action,
      targetType: input.targetType ?? null,
      targetId: input.targetId ?? null,
      reason: input.reason ?? null,
      metadata: input.metadata ?? {},
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
      sessionId: input.sessionId ?? null,
    },
  });
}
