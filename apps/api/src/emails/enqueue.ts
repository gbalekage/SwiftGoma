import type { JobsOptions } from "bullmq";
import { getQueue } from "../queues/index.ts";
import type { EmailJob } from "./index.ts";

export async function enqueueEmail(
  job: EmailJob,
  opts?: JobsOptions,
): Promise<void> {
  await getQueue("email").add(job.template, job, opts);
}
