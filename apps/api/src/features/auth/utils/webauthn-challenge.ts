import { redis } from "../../../lib/redis.ts";
import { PASSKEY_POLICY } from "../config/auth-policy.ts";
import { authRedisKeys } from "../config/redis-keys.ts";
import type { WebAuthnCeremony, WebAuthnChallengeRecord } from "../types.ts";
import { generateToken } from "./crypto.ts";

const CHALLENGE_ID_MAX_LENGTH = 64;

export type WebAuthnChallengeInput = Omit<
  WebAuthnChallengeRecord,
  "ceremony" | "createdAt"
>;

export async function saveChallenge(
  ceremony: WebAuthnCeremony,
  record: WebAuthnChallengeInput,
  ttlSeconds: number = PASSKEY_POLICY.challengeTtlSeconds,
): Promise<string> {
  const challengeId = generateToken(24);
  const value: WebAuthnChallengeRecord = {
    ...record,
    ceremony,
    createdAt: Date.now(),
  };
  await redis.set(
    authRedisKeys.webauthnChallenge(ceremony, challengeId),
    JSON.stringify(value),
    "EX",
    ttlSeconds,
  );
  return challengeId;
}

export async function consumeChallenge(
  ceremony: WebAuthnCeremony,
  challengeId: string,
): Promise<WebAuthnChallengeRecord | null> {
  if (challengeId === "" || challengeId.length > CHALLENGE_ID_MAX_LENGTH) {
    return null;
  }
  const raw = await redis.getdel(
    authRedisKeys.webauthnChallenge(ceremony, challengeId),
  );
  if (!raw) return null;
  try {
    const record = JSON.parse(raw) as WebAuthnChallengeRecord;
    return record.ceremony === ceremony ? record : null;
  } catch {
    return null;
  }
}