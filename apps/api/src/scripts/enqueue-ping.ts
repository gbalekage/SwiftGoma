import { logger } from "../lib/logger.ts";
import { waitForRedis } from "../lib/redis.ts";
import { closeQueues, getQueue, producerConnection } from "../queues/index.ts";

await waitForRedis(producerConnection);

const job = await getQueue("system").add("ping", {
  sentAt: new Date().toISOString(),
});
logger.info({ jobId: job.id }, "Ping job added");

await closeQueues();
