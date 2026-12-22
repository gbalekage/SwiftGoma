import type { Request, Response } from "express";
import { getAuth } from "../middlewares/require-auth.ts";
import {
  confirmTotpSetup,
  disableTwoFactor,
  enableDeviceApproval,
  getTwoFactorStatus,
  regenerateRecoveryCodes,
  startTotpSetup,
  verifyPendingTwoFactor,
} from "../services/two-factor.ts";
import {
  getAuthRequestContext,
  getRequestMeta,
} from "../utils/request-context.ts";
import {
  parseDisableTwoFactor,
  parseTotpCode,
  parseVerifyRecoveryCode,
  parseVerifyTotp,
} from "../validations/two-factor.ts";
import { sendSignInResult } from "./sign-in.ts";

function noStore(res: Response): void {
  res.setHeader("Cache-Control", "no-store");
}

export async function startTotpSetupHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const auth = getAuth(res);
  const result = await startTotpSetup(auth, getRequestMeta(req));
  noStore(res);
  res.status(200).json(result);
}

export async function confirmTotpSetupHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const auth = getAuth(res);
  const { code } = parseTotpCode(req.body);
  const { recoveryCodes, user } = await confirmTotpSetup(
    auth,
    code,
    getRequestMeta(req),
  );
  noStore(res);
  res.status(200).json({
    user,
    recoveryCodes,
    twoFactorSetupRequired: false,
  });
}

export async function verifyTotpHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const ctx = getAuthRequestContext(req);
  const { pendingToken, code } = parseVerifyTotp(req.body);
  const { result } = await verifyPendingTwoFactor(
    { pendingToken, method: "totp", code },
    ctx,
  );
  noStore(res);
  sendSignInResult(res, ctx, result);
}

export async function verifyRecoveryCodeHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const ctx = getAuthRequestContext(req);
  const { pendingToken, code } = parseVerifyRecoveryCode(req.body);
  const { result, recoveryCodesRemaining } = await verifyPendingTwoFactor(
    { pendingToken, method: "recovery_code", code },
    ctx,
  );
  noStore(res);
  sendSignInResult(res, ctx, result, { recoveryCodesRemaining });
}

export async function twoFactorStatusHandler(
  _req: Request,
  res: Response,
): Promise<void> {
  const auth = getAuth(res);
  res.json(await getTwoFactorStatus(auth.userId));
}

export async function regenerateRecoveryCodesHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const auth = getAuth(res);
  const { code } = parseTotpCode(req.body);
  const { recoveryCodes } = await regenerateRecoveryCodes(
    auth,
    code,
    getRequestMeta(req),
  );
  noStore(res);
  res.status(200).json({ recoveryCodes });
}

export async function disableTwoFactorHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const auth = getAuth(res);
  const { code } = parseDisableTwoFactor(req.body);
  const { user } = await disableTwoFactor(auth, code, getRequestMeta(req));
  res.status(200).json({ user });
}

export async function enableDeviceApprovalHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const auth = getAuth(res);
  const { recoveryCodes, user } = await enableDeviceApproval(
    auth,
    getRequestMeta(req),
  );
  noStore(res);
  res.status(200).json({ user, recoveryCodes, twoFactorSetupRequired: false });
}
