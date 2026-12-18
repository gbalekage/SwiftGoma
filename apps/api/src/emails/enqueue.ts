import { getQueue } from "../queues/index.ts";
import type { EmailJob } from "./index.ts";

export async function enqueueEmail(job: EmailJob): Promise<void> {
  await getQueue("email").add(job.template, job);
}
