import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import { env } from "../../../config/env.ts";

const READABLE_ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789";

export function generateToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function generateNumericCode(length = 6): string {
  return String(randomInt(0, 10 ** length)).padStart(length, "0");
}

export function generateReadableCode(length: number, groupSize = 0): string {
  let raw = "";
  for (let i = 0; i < length; i++) {
    raw += READABLE_ALPHABET[randomInt(0, READABLE_ALPHABET.length)];
  }
  if (groupSize <= 0) return raw;
  return (raw.match(new RegExp(`.{1,${groupSize}}`, "g")) ?? [raw]).join("-");
}

export function normalizeReadableCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, "");
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function hmacHex(value: string, context: string): string {
  return createHmac("sha256", env.AUTH_HMAC_SECRET)
    .update(`${context}\u0000${value}`)
    .digest("hex");
}

export function safeEqualHex(a: string, b: string): boolean {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  if (left.length === 0 || left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function safeEqualString(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
