import type { Request, Response } from "express";
import { getAuth } from "../middlewares/require-auth.ts";
import {
  restoreAccount,
  scheduleAccountDeletion,
} from "../services/account.ts";
import {
  confirmEmailChange,
  requestEmailChange,
} from "../services/email-change.ts";
import { listSecurityEvents } from "../services/security-events.ts";
import { clearSessionCookie } from "../utils/cookies.ts";
import { getRequestMeta } from "../utils/request-context.ts";
import {
  parseDeleteAccount,
  parseEmailChangeConfirm,
  parseEmailChangeRequest,
  parseSecurityEventsQuery,
} from "../validations/account.ts";

function noStore(res: Response): void {
  res.setHeader("Cache-Control", "no-store");
}

export async function deleteAccountHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  const input = parseDeleteAccount(req.body);
  const result = await scheduleAccountDeletion(auth, input, getRequestMeta(req));
  if (auth.client !== "mobile") clearSessionCookie(res, auth.client);
  res.status(200).json(result);
}

export async function restoreAccountHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  res.status(200).json(await restoreAccount(auth, getRequestMeta(req)));
}

export async function requestEmailChangeHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  const input = parseEmailChangeRequest(req.body);
  res
    .status(200)
    .json(await requestEmailChange(auth, input, getRequestMeta(req)));
}

export async function confirmEmailChangeHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  const input = parseEmailChangeConfirm(req.body);
  res
    .status(200)
    .json(await confirmEmailChange(auth, input, getRequestMeta(req)));
}

export async function securityEventsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  const query = parseSecurityEventsQuery(req.query);
  res.status(200).json(await listSecurityEvents(auth.userId, query));
}
