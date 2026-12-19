import { randomInt } from "node:crypto";
import { sendOtpEmail } from "../emails/send-otp.ts";
import { logger } from "../lib/logger.ts";
import { closeMailer } from "../lib/mailer.ts";

const to = process.argv[2];
const name = process.argv[3] ?? "Utilisateur test";
if (!to) {
  console.error(
    'Usage: node --env-file-if-exists=.env src/scripts/send-test-otp.ts <email> ["Name"]',
  );
  process.exit(1);
}

const code = String(randomInt(0, 1_000_000)).padStart(6, "0");

await sendOtpEmail(to, {
  name,
  code,
  purpose: "sign-in",
  expiresInMinutes: 10,
});
logger.info("Test OTP email sent");
closeMailer();
