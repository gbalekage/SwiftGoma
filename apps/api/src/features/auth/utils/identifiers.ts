import { badRequest } from "../../../errors/app-error.ts";
import { DRC_PHONE_HINT, normalizePhone } from "../../../lib/sms.ts";

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function toE164(phone: string): string {
  try {
    return `+${normalizePhone(phone)}`;
  } catch {
    throw badRequest(
      `Invalid phone number. ${DRC_PHONE_HINT}`,
      "INVALID_PHONE",
      {
        field: "phone",
      },
    );
  }
}
