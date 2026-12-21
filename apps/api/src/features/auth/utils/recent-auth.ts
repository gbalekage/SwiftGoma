import { prisma } from "../../../lib/prisma.ts";
import { redis } from "../../../lib/redis.ts";
import { REAUTH_POLICY, TWO_FACTOR_POLICY } from "../config/auth-policy.ts";
import { authRedisKeys } from "../config/redis-keys.ts";
import type { AuthContext } from "../types.ts";
import { reauthRequired } from "./two-factor-errors.ts";

export async function markReauthenticated(sessionId: string): Promise<Date> {
  const at = Date.now();
  await redis.set(
    authRedisKeys.reauth(sessionId),
    JSON.stringify({ method: "passkey", at }),
    "EX",
    REAUTH_POLICY.windowSeconds,
  );
  return new Date(at + REAUTH_POLICY.windowSeconds * 1000);
}

export async function assertRecentAuth(
  auth: Pick<AuthContext, "userId" | "sessionId" | "sessionCreatedAt">,
): Promise<void> {
  const ageMs = Date.now() - auth.sessionCreatedAt;
  if (ageMs <= TWO_FACTOR_POLICY.freshSessionSeconds * 1000) return;
  if ((await redis.exists(authRedisKeys.reauth(auth.sessionId))) === 1) return;

  const passkeys = await prisma.passkey.count({
    where: { userId: auth.userId },
  });
  throw reauthRequired(
    passkeys > 0 ? ["passkey", "sign_in_again"] : ["sign_in_again"],
  );
}
