import type { Worker } from "bullmq";
import type { Redis } from "ioredis";
import { createEmailWorker } from "./email.ts";
import { createSystemWorker } from "./system.ts";

export function startWorkers(connection: Redis): Worker[] {
  return [createSystemWorker(connection), createEmailWorker(connection)];
}
