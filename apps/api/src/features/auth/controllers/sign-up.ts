import type { Request, Response } from "express";
import { OTP_POLICY } from "../config/auth-policy.ts";
import {
  resendSignUpCode,
  startSignUp,
  verifySignUp,
} from "../services/sign-up.ts";
import { getAuthRequestContext } from "../utils/request-context.ts";
import {
  parseSignUp,
  parseSignUpResend,
  parseSignUpVerify,
} from "../validations/sign-up.ts";
import { sendSignInResult } from "./sign-in.ts";

export async function signUpHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const ctx = getAuthRequestContext(req);
  const body = parseSignUp(req.body);
  const { expiresInMinutes } = await startSignUp(body, ctx);
  res.status(202).json({
    expiresInMinutes,
    resendAfterSeconds: OTP_POLICY.resendCooldownSeconds,
  });
}

export async function resendSignUpCodeHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const ctx = getAuthRequestContext(req);
  const body = parseSignUpResend(req.body);
  const { expiresInMinutes } = await resendSignUpCode(body, ctx);
  res.status(202).json({
    expiresInMinutes,
    resendAfterSeconds: OTP_POLICY.resendCooldownSeconds,
  });
}

export async function verifySignUpHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const ctx = getAuthRequestContext(req);
  const { device, ...input } = parseSignUpVerify(req.body);
  const result = await verifySignUp(input, device, ctx);

  if (!result.isNewUser) {
    sendSignInResult(res, ctx, result, { isNewUser: false });
    return;
  }

  res.status(201).json({
    status: "authenticated",
    isNewUser: true,
    twoFactorSetupRequired: result.twoFactorSetupRequired,
    user: result.user,
    session: {
      token: result.session.token,
      expiresAt: result.session.expiresAt.toISOString(),
    },
    ...(result.deviceKey ? { deviceKey: result.deviceKey } : {}),
  });
}
