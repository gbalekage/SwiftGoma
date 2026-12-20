import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { ARGON2_PARAMS, PASSWORD_POLICY } from "../config/auth-policy.ts";

const ALGORITHM = "argon2id";
const DUMMY_SALT = randomBytes(ARGON2_PARAMS.saltLength);

interface Argon2Cost {
  memoryKiB: number;
  passes: number;
  parallelism: number;
}

function derive(
  password: string,
  salt: Buffer,
  cost: Argon2Cost,
  tagLength: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2(
      ALGORITHM,
      {
        message: password,
        nonce: salt,
        parallelism: cost.parallelism,
        tagLength,
        memory: cost.memoryKiB,
        passes: cost.passes,
      },
      (err, derivedKey) => (err ? reject(err) : resolve(derivedKey)),
    );
  });
}

const b64 = (buf: Buffer) => buf.toString("base64").replace(/=+$/, "");

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(ARGON2_PARAMS.saltLength);
  const hash = await derive(
    password,
    salt,
    ARGON2_PARAMS,
    ARGON2_PARAMS.tagLength,
  );
  const { memoryKiB, passes, parallelism } = ARGON2_PARAMS;
  return `$${ALGORITHM}$m=${memoryKiB},t=${passes},p=${parallelism}$${b64(salt)}$${b64(hash)}`;
}

interface ParsedHash {
  cost: Argon2Cost;
  salt: Buffer;
  hash: Buffer;
}

function parseHash(stored: string): ParsedHash | null {
  const match =
    /^\$argon2id\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/.exec(
      stored,
    );
  if (!match) return null;
  const [, m, t, p, salt, hash] = match;
  return {
    cost: { memoryKiB: Number(m), passes: Number(t), parallelism: Number(p) },
    salt: Buffer.from(salt!, "base64"),
    hash: Buffer.from(hash!, "base64"),
  };
}

export interface PasswordCheck {
  valid: boolean;
  needsRehash: boolean;
}

export async function verifyPassword(
  password: string,
  stored: string,
): Promise<PasswordCheck> {
  const parsed = parseHash(stored);
  if (!parsed || parsed.hash.length === 0)
    return { valid: false, needsRehash: false };

  const candidate = await derive(
    password,
    parsed.salt,
    parsed.cost,
    parsed.hash.length,
  );
  const valid =
    candidate.length === parsed.hash.length &&
    timingSafeEqual(candidate, parsed.hash);

  const needsRehash =
    parsed.cost.memoryKiB !== ARGON2_PARAMS.memoryKiB ||
    parsed.cost.passes !== ARGON2_PARAMS.passes ||
    parsed.cost.parallelism !== ARGON2_PARAMS.parallelism ||
    parsed.hash.length !== ARGON2_PARAMS.tagLength;

  return { valid, needsRehash: valid && needsRehash };
}

export async function burnPasswordTime(password: string): Promise<void> {
  await derive(password, DUMMY_SALT, ARGON2_PARAMS, ARGON2_PARAMS.tagLength);
}

export function checkPasswordStrength(
  password: string,
  email?: string,
): string | null {
  if (password.length < PASSWORD_POLICY.minLength) {
    return `At least ${PASSWORD_POLICY.minLength} characters`;
  }
  if (password.length > PASSWORD_POLICY.maxLength) {
    return `At most ${PASSWORD_POLICY.maxLength} characters`;
  }
  if (/^(.)\1+$/.test(password)) return "Too simple";
  if (
    email &&
    password.toLowerCase().includes(email.split("@")[0]!.toLowerCase())
  ) {
    return "Must not contain your email";
  }
  return null;
}
