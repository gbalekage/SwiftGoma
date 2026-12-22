import type { Request, Response } from "express";
import { getAuth } from "../middlewares/require-auth.ts";
import {
  listSessions,
  revokeAllSessions,
  revokeOneSession,
  revokeOtherSessions,
} from "../services/sessions.ts";
import { clearSessionCookie } from "../utils/cookies.ts";
import { getRequestMeta } from "../utils/request-context.ts";
import { parseSessionId } from "../validations/sessions.ts";

function noStore(res: Response): void {
  res.setHeader("Cache-Control", "no-store");
}

export async function listSessionsHandler(
  _req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  res.status(200).json({ sessions: await listSessions(auth) });
}

export async function revokeOtherSessionsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  res.status(200).json(await revokeOtherSessions(auth, getRequestMeta(req)));
}

export async function revokeAllSessionsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  const result = await revokeAllSessions(auth, getRequestMeta(req));
  if (auth.client !== "mobile") clearSessionCookie(res, auth.client);
  res.status(200).json(result);
}

export async function revokeSessionHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  const id = parseSessionId(req.params.id);
  await revokeOneSession(auth, id, getRequestMeta(req));
  res.status(204).end();
}
