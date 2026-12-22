import type { Request, Response } from "express";
import { getAuth } from "../middlewares/require-auth.ts";
import {
  deletePasskey,
  finishReauth,
  finishRegistration,
  finishSignIn,
  listPasskeys,
  renamePasskey,
  startReauth,
  startRegistration,
  startSignIn,
} from "../services/passkeys.ts";
import {
  getAuthRequestContext,
  getRequestMeta,
} from "../utils/request-context.ts";
import {
  parsePasskeyId,
  parsePasskeyRegistrationVerify,
  parsePasskeyRename,
  parsePasskeySignInVerify,
  parseReauthOptions,
  parseReauthVerify,
} from "../validations/passkeys.ts";
import { sendSignInResult, signInDevice } from "./sign-in.ts";

function noStore(res: Response): void {
  res.setHeader("Cache-Control", "no-store");
}

export async function passkeyRegisterOptionsHandler(
  _req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  res.status(200).json(await startRegistration(auth));
}

export async function passkeyRegisterVerifyHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  const body = parsePasskeyRegistrationVerify(req.body);
  const passkey = await finishRegistration(
    auth,
    body.challengeId,
    body.response,
    getRequestMeta(req),
    body.name,
  );
  res.status(201).json({ passkey });
}

export async function passkeySignInOptionsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  getAuthRequestContext(req);
  res.status(200).json(await startSignIn());
}

export async function passkeySignInVerifyHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const ctx = getAuthRequestContext(req);
  const body = parsePasskeySignInVerify(req.body, ctx.client);
  const result = await finishSignIn(
    body.challengeId,
    body.response,
    signInDevice(req, ctx.client, body.device),
    ctx,
  );
  sendSignInResult(res, ctx, result);
}

export async function passkeyReauthOptionsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  const input = parseReauthOptions(req.body);
  res.status(200).json(await startReauth(auth, input));
}

export async function passkeyReauthVerifyHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  const body = parseReauthVerify(req.body);
  const result = await finishReauth(
    auth,
    body.challengeId,
    body.response,
    getRequestMeta(req),
  );
  if (result.purpose === "reauth") {
    res.status(200).json({
      reauthenticatedUntil: result.reauthenticatedUntil.toISOString(),
    });
    return;
  }
  res.status(200).json({ confirmationId: result.confirmationId });
}

export async function listPasskeysHandler(
  _req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  res.status(200).json({ passkeys: await listPasskeys(auth.userId) });
}

export async function renamePasskeyHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  const id = parsePasskeyId(req.params.id);
  const { name } = parsePasskeyRename(req.body);
  const passkey = await renamePasskey(auth, id, name, getRequestMeta(req));
  res.status(200).json({ passkey });
}

export async function deletePasskeyHandler(
  req: Request,
  res: Response,
): Promise<void> {
  noStore(res);
  const auth = getAuth(res);
  const id = parsePasskeyId(req.params.id);
  await deletePasskey(auth, id, getRequestMeta(req));
  res.status(204).end();
}
