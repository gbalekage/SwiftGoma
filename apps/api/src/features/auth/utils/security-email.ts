import type { EmailJob } from "../../../emails/index.ts";
import { enqueueEmail } from "../../../emails/enqueue.ts";
import { logger } from "../../../lib/logger.ts";
import { prisma } from "../../../lib/prisma.ts";

export interface EmailRecipient {
  to: string;
  name: string;
}

export async function getEmailRecipient(
  userId: string,
): Promise<EmailRecipient | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, name: true },
  });

  return user ? { to: user.email, name: user.name ?? user.email } : null;
}

export function queueSecurityEmail(job: EmailJob): void {
  enqueueEmail(job).catch((err: unknown) => {
    logger.error(
      { err, template: job.template },
      "Security email could not be queued",
    );
  });
}
