import { unauthorized } from "../../../errors/app-error.ts";
import { prisma } from "../../../lib/prisma.ts";
import { PUBLIC_USER_SELECT, type PublicUser } from "../../users/types.ts";
import { TWO_FACTOR_REQUIRED_ROLES } from "../config/auth-policy.ts";
import type { AuthContext } from "../types.ts";
import { recordAuthEvent } from "../utils/auth-events.ts";
import type { RequestMeta } from "../utils/request-context.ts";
import { revokeSession } from "../utils/session.ts";

export async function getCurrentUser(
  userId: string,
): Promise<{ user: PublicUser; twoFactorSetupRequired: boolean }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: PUBLIC_USER_SELECT,
  });
  if (!user)
    throw unauthorized("Session expired or revoked", "SESSION_INVALID");
  return {
    user,
    twoFactorSetupRequired:
      TWO_FACTOR_REQUIRED_ROLES.has(user.role) && !user.twoFactorEnabled,
  };
}

export async function signOut(
  auth: AuthContext,
  meta: RequestMeta,
): Promise<void> {
  await revokeSession(auth.sessionId, "logout");
  await recordAuthEvent({
    type: "session.logout",
    userId: auth.userId,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { client: auth.client },
  });
}
