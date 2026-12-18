import { sendEmail } from "../lib/mailer.ts";
import { otpEmail, type OtpEmailData } from "./templates/otp.ts";

export async function sendOtpEmail(
  to: string,
  data: OtpEmailData,
): Promise<void> {
  await sendEmail({ to, ...otpEmail(data) });
}

export type { OtpEmailData, OtpPurpose } from "./templates/otp.ts";
