import { redis } from "../../../lib/redis.ts";
import { OAUTH_POLICY } from "../config/auth-policy.ts";
import { authRedisKeys } from "../config/redis-keys.ts";
import { generateToken, sha256Hex } from "./crypto.ts";

const NONCE_MAX_LENGTH = 128;

export interface IssuedOAuthNonce {
  nonce: string;
  expiresInSeconds: number;
}

export async function issueOAuthNonce(): Promise<IssuedOAuthNonce> {
  const nonce = generateToken(32);
  await redis.set(
    authRedisKeys.oauthNonce(sha256Hex(nonce)),
    "1",
    "EX",
    OAUTH_POLICY.nonceTtlSeconds,
  );
  return { nonce, expiresInSeconds: OAUTH_POLICY.nonceTtlSeconds };
}

export async function consumeOAuthNonce(nonce: string): Promise<boolean> {
  if (nonce === "" || nonce.length > NONCE_MAX_LENGTH) return false;
  const value = await redis.getdel(authRedisKeys.oauthNonce(sha256Hex(nonce)));
  return value !== null;
}
