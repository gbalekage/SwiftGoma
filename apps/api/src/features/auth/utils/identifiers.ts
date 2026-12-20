import { badRequest } from "../../../errors/app-error.ts";
import { normalizePhone } from "../../../lib/sms.ts";

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function toE164(phone: string): string {
  let digits: string;
  try {
    digits = normalizePhone(phone);
  } catch {
    throw badRequest("Invalid phone number", "INVALID_PHONE");
  }
  if (!/^[1-9]\d{6,14}$/.test(digits)) {
    throw badRequest("Invalid phone number", "INVALID_PHONE");
  }
  return `+${digits}`;
}
