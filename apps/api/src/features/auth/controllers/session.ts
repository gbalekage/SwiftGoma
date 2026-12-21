import type { Request, Response } from "express";
import { getAuth } from "../middlewares/require-auth.ts";
import { getCurrentUser, signOut } from "../services/session.ts";
import { clearSessionCookie } from "../utils/cookies.ts";
import { getRequestMeta } from "../utils/request-context.ts";

export async function getSessionHandler(
  _req: Request,
  res: Response,
): Promise<void> {
  const auth = getAuth(res);
  const { user, twoFactorSetupRequired } = await getCurrentUser(auth.userId);
  res.json({
    user,
    twoFactorSetupRequired,
    session: {
      id: auth.sessionId,
      kind: auth.kind,
      client: auth.client,
      deviceId: auth.deviceId,
      twoFactorSatisfied: auth.twoFactorSatisfied,
    },
  });
}

export async function signOutHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const auth = getAuth(res);
  await signOut(auth, getRequestMeta(req));
  if (auth.client !== "mobile") clearSessionCookie(res, auth.client);
  res.status(204).end();
}
