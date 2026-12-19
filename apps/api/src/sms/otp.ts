import { sendSms } from "../lib/sms.ts";

export type SmsOtpPurpose =
  | "sign-in"
  | "phone-verification"
  | "payout"
  | "refund";

const LABELS: Record<SmsOtpPurpose, string> = {
  "sign-in": "de connexion",
  "phone-verification": "de vérification",
  payout: "pour confirmer le versement",
  refund: "pour confirmer le remboursement",
};

export interface SmsOtpData {
  code: string;
  purpose: SmsOtpPurpose;
  expiresInMinutes: number;
}

export function otpSms(data: SmsOtpData): string {
  return `SwiftGoma : votre code ${LABELS[data.purpose]} est ${data.code}. Il expire dans ${data.expiresInMinutes} min. Ne le partagez avec personne.`;
}

export function sendOtpSms(
  phone: string,
  data: SmsOtpData,
): Promise<string | undefined> {
  return sendSms({ to: phone, text: otpSms(data) });
}
