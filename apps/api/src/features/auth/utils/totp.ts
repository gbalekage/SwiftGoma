import { createHmac, randomBytes } from "node:crypto";
import { TOTP_POLICY } from "../config/auth-policy.ts";
import { safeEqualString } from "./crypto.ts";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const CODE_PATTERN = new RegExp(`^\\d{${TOTP_POLICY.digits}}$`);

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) throw new Error("Invalid base32 character");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): Buffer {
  return randomBytes(TOTP_POLICY.secretBytes);
}

export function totpStep(nowMs = Date.now()): number {
  return Math.floor(nowMs / 1000 / TOTP_POLICY.periodSeconds);
}

export function hotp(secret: Uint8Array, counter: number): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", secret).update(message).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary =
    ((digest[offset]! & 0x7f) << 24) |
    (digest[offset + 1]! << 16) |
    (digest[offset + 2]! << 8) |
    digest[offset + 3]!;
  return String(binary % 10 ** TOTP_POLICY.digits).padStart(
    TOTP_POLICY.digits,
    "0",
  );
}

export function verifyTotp(
  secret: Uint8Array,
  code: string,
  lastUsedStep: number | null,
  nowMs = Date.now(),
): number | null {
  const normalized = code.replace(/\s/g, "");
  if (!CODE_PATTERN.test(normalized)) return null;

  const current = totpStep(nowMs);
  for (let delta = -TOTP_POLICY.window; delta <= TOTP_POLICY.window; delta++) {
    const step = current + delta;
    if (step < 0) continue;
    if (lastUsedStep !== null && step <= lastUsedStep) continue;
    if (safeEqualString(hotp(secret, step), normalized)) return step;
  }
  return null;
}

export function totpUri(secret: Uint8Array, accountName: string): string {
  const issuer = TOTP_POLICY.issuer;
  const label = encodeURIComponent(`${issuer}:${accountName}`);
  const params = new URLSearchParams({
    secret: base32Encode(secret),
    issuer,
    algorithm: "SHA1",
    digits: String(TOTP_POLICY.digits),
    period: String(TOTP_POLICY.periodSeconds),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}
