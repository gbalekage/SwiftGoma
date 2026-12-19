import nodemailer from "nodemailer";
import { env, isProduction } from "../config/env.ts";
import { logger } from "./logger.ts";

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

const transporter = env.SMTP_HOST
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      requireTLS: env.SMTP_PORT !== 465,
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
      pool: true,
      maxConnections: 2,
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 60_000,
    })
  : null;

export async function sendEmail(
  message: EmailMessage,
): Promise<string | undefined> {
  if (!transporter) {
    logger.info(
      { to: message.to, subject: message.subject, text: message.text },
      "Email not sent (SMTP not configured)",
    );
    return undefined;
  }

  const info = await transporter.sendMail({
    from: env.EMAIL_FROM,
    replyTo: env.EMAIL_REPLY_TO || undefined,
    to: message.to,
    subject: message.subject,
    html: message.html,
    text: message.text,
  });

  logger.info(
    { messageId: info.messageId, ...(!isProduction && { to: message.to }) },
    "Email sent",
  );
  return info.messageId;
}

export async function verifyMailer(): Promise<void> {
  if (!transporter) {
    logger.warn("SMTP not configured: emails will only be logged");
    return;
  }
  try {
    await transporter.verify();
    logger.info({ host: env.SMTP_HOST }, "SMTP ready");
  } catch (err) {
    logger.error({ err, host: env.SMTP_HOST }, "SMTP verification failed");
  }
}

export function closeMailer(): void {
  transporter?.close();
}
