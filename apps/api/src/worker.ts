import { logger } from "./lib/logger.ts";
import { closeMailer, verifyMailer } from "./lib/mailer.ts";
import { closeDatabase } from "./lib/prisma.ts";
import {
  closeRedis,
  closeRedisConnection,
  createRedisConnection,
  waitForRedis,
} from "./lib/redis.ts";
import { closeQueues } from "./queues/index.ts";
import { startWorkers } from "./workers/index.ts";
import { scheduleSystemJobs } from "./workers/system.ts";

process.on("unhandledRejection", (reason) => {
  logger.error({ err: reason }, "Unhandled rejection");
});

process.on("uncaughtException", (err) => {
  logger.fatal({ err }, "Uncaught exception");
  process.exit(1);
});

const workerConnection = createRedisConnection("worker", {
  maxRetriesPerRequest: null,
});

try {
  await waitForRedis(workerConnection);
} catch (err) {
  logger.fatal({ err }, "Could not connect to Redis");
  process.exit(1);
}

await verifyMailer();

const workers = startWorkers(workerConnection);
logger.info(
  `Worker process started (${workers.map((w) => w.name).join(", ")})`,
);

try {
  await scheduleSystemJobs();
} catch (err) {
  logger.error({ err }, "System job schedulers could not be registered");
}

let shuttingDown = false;

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`${signal} received, waiting for active jobs to finish`);
    try {
      await Promise.all(workers.map((worker) => worker.close()));
      await closeQueues();
      closeMailer();
      await closeRedisConnection(workerConnection);
      await Promise.all([closeRedis(), closeDatabase()]);
      process.exit(0);
    } catch (err) {
      logger.error({ err }, "Error during worker shutdown");
      process.exit(1);
    }
  });
}
