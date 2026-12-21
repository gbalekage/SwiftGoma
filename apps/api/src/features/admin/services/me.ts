import { unauthorized } from "../../../errors/app-error.ts";
import { prisma } from "../../../lib/prisma.ts";
import type { AuthContext } from "../../auth/types.ts";
import { PUBLIC_USER_SELECT, type PublicUser } from "../../users/types.ts";

export interface AdminMe {
  user: PublicUser;
  twoFactor: { enabled: boolean; recoveryCodesRemaining: number };
  session: { createdAt: Date; expiresAt: Date };
}

const sessionInvalid = () =>
  unauthorized("Session expired or revoked", "SESSION_INVALID");

export async function getAdminMe(auth: AuthContext): Promise<AdminMe> {
  const [user, session, recoveryCodesRemaining] = await Promise.all([
    prisma.user.findUnique({
      where: { id: auth.userId },
      select: PUBLIC_USER_SELECT,
    }),
    prisma.session.findUnique({
      where: { id: auth.sessionId },
      select: { createdAt: true, expiresAt: true },
    }),
    prisma.recoveryCode.count({
      where: { userId: auth.userId, usedAt: null },
    }),
  ]);
  if (!user || !session) throw sessionInvalid();

  return {
    user,
    twoFactor: {
      enabled: user.twoFactorEnabled,
      recoveryCodesRemaining: user.twoFactorEnabled ? recoveryCodesRemaining : 0,
    },
    session,
  };
}
