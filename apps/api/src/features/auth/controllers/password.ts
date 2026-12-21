import type { Request, Response } from "express";
import { getAuth } from "../middlewares/require-auth.ts";
import {
  changePassword,
  confirmPasswordReset,
  getPasswordStatus,
  reauthWithPassword,
  removePassword,
  requestPasswordReset,
  setPassword,
  signInWithPassword,
} from "../services/password.ts";
import {
  getAuthRequestContext,
  getRequestMeta,
} from "../utils/request-context.ts";
import {
  parseChangePassword,
  parsePasswordReauth,
  parsePasswordResetConfirm,
  parsePasswordResetRequest,
  parsePasswordSignIn,
  parseSetPassword,
} from "../validations/password.ts";
import { sendSignInResult, signInDevice } from "./sign-in.ts";

function noStore(res: Response): void {
  res.setHeader("Cache-Control", "no-store");
}

export async function passwordSignInHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const ctx = getAuthRequestContext(req);
  const body = parsePasswordSignIn(req.body, ctx.client);
  const result = await signInWithPassword(
    { email: body.email, password: body.password },
    signInDevice(req, ctx.client, body.device),
    ctx,
  );
  sendSignInResult(res, ctx, result);
}

export async function passwordResetRequestHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const ctx = getAuthRequestContext(req);
  const body = parsePasswordResetRequest(req.body);
  res.status(200).json(await requestPasswordReset(body, ctx));
}

export async function passwordResetConfirmHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const ctx = getAuthRequestContext(req);
  const body = parsePasswordResetConfirm(req.body);
  res.status(200).json(await confirmPasswordReset(body, ctx));
}

export async function passwordReauthHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  const { password } = parsePasswordReauth(req.body);
  const { reauthenticatedUntil } = await reauthWithPassword(
    auth,
    password,
    getRequestMeta(req),
  );
  res
    .status(200)
    .json({ reauthenticatedUntil: reauthenticatedUntil.toISOString() });
}

export async function passwordStatusHandler(
  _req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  res.status(200).json(await getPasswordStatus(auth.userId));
}

export async function setPasswordHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  const { newPassword } = parseSetPassword(req.body);
  res
    .status(200)
    .json(await setPassword(auth, newPassword, getRequestMeta(req)));
}

export async function changePasswordHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  const { currentPassword, newPassword } = parseChangePassword(req.body);
  res
    .status(200)
    .json(
      await changePassword(
        auth,
        currentPassword,
        newPassword,
        getRequestMeta(req),
      ),
    );
}

export async function removePasswordHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  await removePassword(auth, getRequestMeta(req));
  res.status(204).end();
}
