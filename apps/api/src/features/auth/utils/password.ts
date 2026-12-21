import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { logger } from "../../../lib/logger.ts";
import { ARGON2_PARAMS, PASSWORD_POLICY } from "../config/auth-policy.ts";

const ALGORITHM = "argon2id";
const DUMMY_SALT = randomBytes(ARGON2_PARAMS.saltLength);
const COMMON_PASSWORDS_FILE = new URL(
  "../data/common-passwords.txt",
  import.meta.url,
);
/** Shorter local parts (e.g. "jo@…") would reject too many passwords. */
const EMAIL_LOCAL_PART_MIN_LENGTH = 3;

export type PasswordWeakness =
  | "too_short"
  | "too_long"
  | "too_simple"
  | "contains_email"
  | "common"
  | "same_as_current";

interface Argon2Cost {
  memoryKiB: number;
  passes: number;
  parallelism: number;
}

function loadCommonPasswords(): ReadonlySet<string> {
  try {
    const content = readFileSync(COMMON_PASSWORDS_FILE, "utf8");
    const set = new Set<string>();
    for (const line of content.split(/\r?\n/)) {
      if (line !== "") set.add(line.normalize("NFKC").toLowerCase());
    }
    return set;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    logger.warn(
      "src/features/auth/data/common-passwords.txt not found: the common password check is disabled",
    );
    return new Set();
  }
}

const COMMON_PASSWORDS = loadCommonPasswords();

/** Same input on every platform: composed and compatibility forms collapse. Never trimmed. */
function normalizePassword(password: string): string {
  return password.normalize("NFKC");
}

function characterCount(value: string): number {
  return [...value].length;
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
  const normalized = normalizePassword(password);
  const salt = randomBytes(ARGON2_PARAMS.saltLength);
  const hash = await derive(
    normalized,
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
  const normalized = normalizePassword(password);
  const parsed = parseHash(stored);
  if (!parsed || parsed.hash.length === 0) {
    await burnPasswordTime(normalized);
    return { valid: false, needsRehash: false };
  }

  const candidate = await derive(
    normalized,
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

/** Same cost as a real verification, for accounts that have no password. */
export async function burnPasswordTime(password: string): Promise<void> {
  await derive(
    normalizePassword(password),
    DUMMY_SALT,
    ARGON2_PARAMS,
    ARGON2_PARAMS.tagLength,
  );
}

export function checkPasswordStrength(
  password: string,
  options: { email?: string; current?: string } = {},
): PasswordWeakness | null {
  const normalized = normalizePassword(password);
  const length = characterCount(normalized);
  if (length < PASSWORD_POLICY.minLength) return "too_short";
  if (length > PASSWORD_POLICY.maxLength) return "too_long";
  if (/^(.)\1+$/su.test(normalized)) return "too_simple";

  const lower = normalized.toLowerCase();
  const localPart = options.email
    ?.split("@")[0]
    ?.normalize("NFKC")
    .toLowerCase();
  if (
    localPart &&
    localPart.length >= EMAIL_LOCAL_PART_MIN_LENGTH &&
    lower.includes(localPart)
  ) {
    return "contains_email";
  }
  if (COMMON_PASSWORDS.has(lower)) return "common";
  if (
    options.current !== undefined &&
    normalized === normalizePassword(options.current)
  ) {
    return "same_as_current";
  }
  return null;
}
