import { env } from "../../../config/env.ts";
import type { EmailJob } from "../../../emails/index.ts";
import { enqueueEmail } from "../../../emails/enqueue.ts";
import { UserRole } from "../../../generated/prisma/enums.ts";
import { logger } from "../../../lib/logger.ts";
import { prisma } from "../../../lib/prisma.ts";

const WEB_DEVICE_LABEL = "navigateur web";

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

export function notifyAdminSignIn(
  user: { role: UserRole; email: string; name: string | null },
  deviceId: string,
): void {
  if (user.role !== UserRole.admin) return;

  const activityUrl = env.WEB_ADMIN_ORIGINS[0];
  if (!activityUrl) {
    logger.warn("WEB_ADMIN_ORIGINS is empty: admin sign-in email not sent");
    return;
  }

  void (async () => {
    const device = await prisma.device.findUnique({
      where: { id: deviceId },
      select: { name: true },
    });
    queueSecurityEmail({
      template: "new-sign-in",
      to: user.email,
      data: {
        name: user.name ?? user.email,
        device: device?.name ?? WEB_DEVICE_LABEL,
        activityUrl,
      },
    });
  })().catch((err: unknown) => {
    logger.error({ err }, "Admin sign-in email could not be queued");
  });
}
