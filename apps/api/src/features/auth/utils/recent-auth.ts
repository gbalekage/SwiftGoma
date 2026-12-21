import { prisma } from "../../../lib/prisma.ts";
import { redis } from "../../../lib/redis.ts";
import { REAUTH_POLICY, TWO_FACTOR_POLICY } from "../config/auth-policy.ts";
import { authRedisKeys } from "../config/redis-keys.ts";
import type { AuthContext } from "../types.ts";
import { reauthRequired, type ReauthMethod } from "./two-factor-errors.ts";

export type ReauthProof = "passkey" | "password";

export async function markReauthenticated(
  sessionId: string,
  method: ReauthProof,
): Promise<Date> {
  const at = Date.now();
  await redis.set(
    authRedisKeys.reauth(sessionId),
    JSON.stringify({ method, at }),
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

  const user = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: { passwordHash: true, _count: { select: { passkeys: true } } },
  });
  const methods: ReauthMethod[] = [];
  if (user && user._count.passkeys > 0) methods.push("passkey");
  if (user?.passwordHash) methods.push("password");
  methods.push("sign_in_again");
  throw reauthRequired(methods);
}
