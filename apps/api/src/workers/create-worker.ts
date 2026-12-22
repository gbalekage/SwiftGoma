import { Worker, type Job } from "bullmq";
import type { Redis } from "ioredis";
import { logger } from "../lib/logger.ts";
import type { QueueName, QueuePayloads } from "../queues/index.ts";

type Processor<N extends QueueName> = (
  job: Job<QueuePayloads[N]>,
) => Promise<unknown>;

export function createWorker<N extends QueueName>(
  name: N,
  processor: Processor<N>,
  connection: Redis,
  concurrency = 1,
): Worker<QueuePayloads[N]> {
  const worker = new Worker<QueuePayloads[N]>(name, processor, {
    connection,
    concurrency,
  });

  worker.on("completed", (job) => {
    logger.debug(
      { queue: name, jobId: job.id, job: job.name },
      "Job completed",
    );
  });

  worker.on("failed", (job, err) => {
    const willRetry =
      job !== undefined && job.attemptsMade < (job.opts.attempts ?? 1);
    const context = {
      err,
      queue: name,
      jobId: job?.id,
      job: job?.name,
      attemptsMade: job?.attemptsMade,
    };
    if (willRetry) logger.warn(context, "Job failed, will retry");
    else logger.error(context, "Job failed");
  });

  worker.on("error", (err) => {
    logger.error({ err, queue: name }, "Worker error");
  });

  return worker;
}
