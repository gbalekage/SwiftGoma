import { randomInt } from "node:crypto";
import { logger } from "../lib/logger.ts";
import { sendOtpSms } from "../sms/otp.ts";

const to = process.argv[2];
if (!to) {
  console.error(
    "Usage: node --env-file-if-exists=.env src/scripts/send-test-sms.ts <phone>",
  );
  process.exit(1);
}

const code = String(randomInt(0, 1_000_000)).padStart(6, "0");

const messageId = await sendOtpSms(to, {
  code,
  purpose: "phone-verification",
  expiresInMinutes: 10,
});
logger.info({ messageId }, "Test SMS done");
