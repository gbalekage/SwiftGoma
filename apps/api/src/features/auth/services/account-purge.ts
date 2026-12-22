import { AppError } from "../../../errors/app-error.ts";
import { UserStatus } from "../../../generated/prisma/enums.ts";
import { logger } from "../../../lib/logger.ts";
import { prisma } from "../../../lib/prisma.ts";
import { deleteAccount } from "./account.ts";

const BATCH_SIZE = 100;
const SKIPPED_CODES = new Set([
  "SHOP_OWNER_CANNOT_DELETE",
  "ADMIN_CANNOT_SELF_DELETE",
]);

export interface PurgeResult {
  deleted: number;
  skipped: number;
  failed: number;
}

export async function purgeScheduledAccounts(): Promise<PurgeResult> {
  const now = new Date();
  const result: PurgeResult = { deleted: 0, skipped: 0, failed: 0 };
  let lastId: string | null = null;

  for (;;) {
    const batch: { id: string }[] = await prisma.user.findMany({
      where: {
        deletionScheduledAt: { lte: now },
        status: { not: UserStatus.deleted },
        ...(lastId ? { id: { gt: lastId } } : {}),
      },
      select: { id: true },
      orderBy: { id: "asc" },
      take: BATCH_SIZE,
    });
    if (batch.length === 0) break;

    for (const { id } of batch) {
      try {
        const outcome = await deleteAccount(id, { actor: "system" });
        if (outcome === "deleted") result.deleted += 1;
      } catch (err) {
        if (err instanceof AppError && SKIPPED_CODES.has(err.code)) {
          result.skipped += 1;
          logger.warn(
            { userId: id, code: err.code },
            "Scheduled account deletion skipped",
          );
        } else {
          result.failed += 1;
          logger.error({ err, userId: id }, "Scheduled account deletion failed");
        }
      }
    }

    lastId = batch.at(-1)?.id ?? null;
    if (batch.length < BATCH_SIZE) break;
  }

  logger.info(
    result,
    `Account purge done: ${result.deleted} account(s) deleted`,
  );
  return result;
}
