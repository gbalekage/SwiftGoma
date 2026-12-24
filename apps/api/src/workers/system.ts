import type { Redis } from "ioredis";
import { purgeScheduledAccounts } from "../features/auth/services/account-purge.ts";
import { logger } from "../lib/logger.ts";
import { getQueue, SYSTEM_JOBS } from "../queues/index.ts";
import { createWorker } from "./create-worker.ts";

const ACCOUNT_PURGE_SCHEDULER_ID = "account-purge-daily";

// Upserting by a fixed id updates the scheduler instead of adding a duplicate.
export async function scheduleSystemJobs(): Promise<void> {
  await getQueue("system").upsertJobScheduler(
    ACCOUNT_PURGE_SCHEDULER_ID,
    { pattern: "0 2 * * *", tz: "UTC" },
    { name: SYSTEM_JOBS.accountPurge, data: {} },
  );
}

export function createSystemWorker(connection: Redis) {
  return createWorker(
    "system",
    async (job) => {
      if (job.name === SYSTEM_JOBS.accountPurge) {
        return purgeScheduledAccounts();
      }
      logger.info(
        { jobId: job.id, job: job.name, sentAt: job.data.sentAt },
        "System job processed",
      );
      return { ok: true };
    },
    connection,
  );
}
