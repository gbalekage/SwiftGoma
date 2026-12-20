import { RECOVERY_CODE_COUNT } from "../config/auth-policy.ts";
import {
  generateReadableCode,
  hmacHex,
  normalizeReadableCode,
} from "./crypto.ts";

const CONTEXT = "recovery-code";
const LENGTH = 10;
const GROUP = 5;

export function generateRecoveryCodes(): { codes: string[]; hashes: string[] } {
  const codes = new Set<string>();
  while (codes.size < RECOVERY_CODE_COUNT) {
    codes.add(generateReadableCode(LENGTH, GROUP));
  }
  const list = [...codes];
  return { codes: list, hashes: list.map(hashRecoveryCode) };
}

export function hashRecoveryCode(code: string): string {
  return hmacHex(normalizeReadableCode(code), CONTEXT);
}

export function isRecoveryCodeFormat(code: string): boolean {
  return /^[A-Z0-9]{10}$/.test(normalizeReadableCode(code));
}
