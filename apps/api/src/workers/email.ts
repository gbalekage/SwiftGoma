import type { Redis } from "ioredis";
import { renderEmail } from "../emails/index.ts";
import { sendEmail } from "../lib/mailer.ts";
import { createWorker } from "./create-worker.ts";

export function createEmailWorker(connection: Redis) {
  return createWorker(
    "email",
    async (job) => {
      if (
        job.data.template === "otp" &&
        Date.now() > job.timestamp + job.data.data.expiresInMinutes * 60_000
      ) {
        return { skipped: "otp-expired" };
      }
      const email = renderEmail(job.data);
      const messageId = await sendEmail({ to: job.data.to, ...email });
      return { messageId };
    },
    connection,
    2,
  );
}
