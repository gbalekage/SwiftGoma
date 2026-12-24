import { Queue, type DefaultJobOptions } from "bullmq";
import type { EmailJob } from "../emails/index.ts";
import { logger } from "../lib/logger.ts";
import { closeRedisConnection, createRedisConnection } from "../lib/redis.ts";

export interface QueuePayloads {
  system: { sentAt?: string };
  email: EmailJob;
}

export const SYSTEM_JOBS = {
  accountPurge: "account-purge",
} as const;

export type QueueName = keyof QueuePayloads;

export const defaultJobOptions: DefaultJobOptions = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5_000 },
  removeOnComplete: { age: 24 * 3600, count: 1000 },
  removeOnFail: { age: 7 * 24 * 3600 },
};

export const producerConnection = createRedisConnection("queue-producer", {
  maxRetriesPerRequest: 1,
});

const queues = new Map<QueueName, Queue>();

export function getQueue<N extends QueueName>(
  name: N,
): Queue<QueuePayloads[N]> {
  let queue = queues.get(name);
  if (!queue) {
    queue = new Queue(name, {
      connection: producerConnection,
      defaultJobOptions,
    });
    queue.on("error", (err: Error) => {
      logger.error({ err, queue: name }, "Queue error");
    });
    queues.set(name, queue);
  }
  return queue as Queue<QueuePayloads[N]>;
}

export async function closeQueues(): Promise<void> {
  await Promise.all([...queues.values()].map((queue) => queue.close()));
  queues.clear();
  await closeRedisConnection(producerConnection);
}
