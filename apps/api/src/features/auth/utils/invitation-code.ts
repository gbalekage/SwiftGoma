import { RIDER_INVITATION_TTL_SECONDS } from "../config/auth-policy.ts";
import {
  generateReadableCode,
  hmacHex,
  normalizeReadableCode,
} from "./crypto.ts";

const CONTEXT = "rider-invitation";
const LENGTH = 8;
const GROUP = 4;

export function generateInvitationCode(): { code: string; codeHash: string } {
  const code = generateReadableCode(LENGTH, GROUP);
  return { code, codeHash: hashInvitationCode(code) };
}

export function hashInvitationCode(code: string): string {
  return hmacHex(normalizeReadableCode(code), CONTEXT);
}

export function isInvitationCodeFormat(code: string): boolean {
  return /^[A-Z0-9]{8}$/.test(normalizeReadableCode(code));
}

export function invitationExpiresAt(nowMs = Date.now()): Date {
  return new Date(nowMs + RIDER_INVITATION_TTL_SECONDS * 1000);
}
