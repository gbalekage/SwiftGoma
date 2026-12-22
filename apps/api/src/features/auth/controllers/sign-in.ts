import type { Request, Response } from "express";
import { DevicePlatform } from "../../../generated/prisma/enums.ts";
import { OTP_POLICY } from "../config/auth-policy.ts";
import {
  requestEmailSignInCode,
  verifyEmailSignIn,
  type SignInDevice,
  type SignInResult,
} from "../services/sign-in.ts";
import type { AuthClient } from "../types.ts";
import {
  readDeviceCookie,
  setDeviceCookie,
  setSessionCookie,
} from "../utils/cookies.ts";
import {
  getAuthRequestContext,
  type AuthRequestContext,
} from "../utils/request-context.ts";
import {
  validationError,
  type MobileDeviceBody,
} from "../validations/common.ts";
import {
  parseEmailSignIn,
  parseEmailSignInVerify,
} from "../validations/sign-in.ts";

export function signInDevice(
  req: Request,
  client: AuthClient,
  mobileDevice: MobileDeviceBody | null,
): SignInDevice {
  if (client === "mobile") {
    if (!mobileDevice) {
      throw validationError([{ field: "device", message: "Required" }]);
    }
    return mobileDevice;
  }
  return {
    platform: DevicePlatform.web,
    key: readDeviceCookie(req, client),
    name: null,
  };
}

export function sendSignInResult(
  res: Response,
  ctx: AuthRequestContext,
  result: SignInResult,
  extra: Record<string, unknown> = {},
): void {
  const webClient = ctx.client === "mobile" ? null : ctx.client;
  if (webClient && result.deviceKey) {
    setDeviceCookie(res, webClient, result.deviceKey);
  }
  const mobileDeviceKey =
    !webClient && result.deviceKey ? { deviceKey: result.deviceKey } : {};

  if (result.status === "two_factor_required") {
    res.status(200).json({
      status: result.status,
      ...extra,
      pendingToken: result.pendingToken,
      expiresInSeconds: result.expiresInSeconds,
      factors: result.factors,
      ...(result.approval ? { approval: result.approval } : {}),
      ...mobileDeviceKey,
    });
    return;
  }

  const body = {
    status: result.status,
    ...extra,
    twoFactorSetupRequired: result.twoFactorSetupRequired,
    user: result.user,
  };

  if (webClient) {
    setSessionCookie(
      res,
      webClient,
      result.session.token,
      result.session.absoluteExpiresAt,
    );
    res.status(200).json({
      ...body,
      session: { expiresAt: result.session.expiresAt.toISOString() },
    });
    return;
  }

  res.status(200).json({
    ...body,
    session: {
      token: result.session.token,
      expiresAt: result.session.expiresAt.toISOString(),
    },
    ...mobileDeviceKey,
  });
}

export async function requestEmailSignInHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const ctx = getAuthRequestContext(req);
  const body = parseEmailSignIn(req.body);
  const { expiresInMinutes } = await requestEmailSignInCode(body, ctx);
  res.status(202).json({
    expiresInMinutes,
    resendAfterSeconds: OTP_POLICY.resendCooldownSeconds,
  });
}

export async function verifyEmailSignInHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const ctx = getAuthRequestContext(req);
  const { device, ...input } = parseEmailSignInVerify(req.body, ctx.client);
  const result = await verifyEmailSignIn(
    input,
    signInDevice(req, ctx.client, device),
    ctx,
  );
  sendSignInResult(res, ctx, result);
}
