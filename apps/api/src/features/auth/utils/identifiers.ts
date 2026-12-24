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

export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at <= 0) return "***";
  const local = email.slice(0, at);
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  const hidden = "*".repeat(Math.max(local.length - visible.length, 1));
  return `${visible}${hidden}@${email.slice(at + 1)}`;
}
