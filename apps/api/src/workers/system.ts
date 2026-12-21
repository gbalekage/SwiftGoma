import type { Redis } from "ioredis";
import { logger } from "../lib/logger.ts";
import { createWorker } from "./create-worker.ts";

export function createSystemWorker(connection: Redis) {
  return createWorker(
    "system",
    async (job) => {
      logger.info(
        { jobId: job.id, job: job.name, sentAt: job.data.sentAt },
        "System job processed",
      );
      return { ok: true };
    },
    connection,
  );
}
