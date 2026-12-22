import { forbidden } from "../../../errors/app-error.ts";
import {
  AuthMethod,
  DeviceStatus,
  SessionKind,
  TwoFactorMethod,
  type DevicePlatform,
} from "../../../generated/prisma/enums.ts";
import { logger } from "../../../lib/logger.ts";
import { prisma } from "../../../lib/prisma.ts";
import { PUBLIC_USER_SELECT, type PublicUser } from "../../users/types.ts";
import {
  DEVICE_APPROVAL_TTL_SECONDS,
  TWO_FACTOR_REQUIRED_ROLES,
} from "../config/auth-policy.ts";
import {
  announceApprovalRequest,
  createApprovalRequest,
} from "./device-approval.ts";
import type { SecondFactor } from "../types.ts";
import { canUseApp, invalidOtp } from "../utils/access.ts";
import { recordAuthEvent } from "../utils/auth-events.ts";
import { resolveDevice } from "../utils/device.ts";
import { normalizeEmail } from "../utils/identifiers.ts";
import {
  clearOtp,
  enqueueOtpEmail,
  issueOtp,
  otpSubject,
  verifyOtp,
  type OtpOwner,
} from "../utils/otp.ts";
import { createPendingTwoFactor } from "../utils/pending-two-factor.ts";
import type { AuthRequestContext } from "../utils/request-context.ts";
import { createSession, type CreatedSession } from "../utils/session.ts";
import { notifyAdminSignIn } from "../utils/security-email.ts";

const SIGN_IN_TARGET = { channel: "email", purpose: "sign-in" } as const;

export interface SignInDevice {
  platform: DevicePlatform;
  key: string | null;
  name: string | null;
}

export type SignInResult =
  | {
      status: "authenticated";
      kind: SessionKind;
      user: PublicUser;
      session: CreatedSession;
      twoFactorSetupRequired: boolean;
      deviceKey: string | null;
    }
  | {
      status: "two_factor_required";
      kind: SessionKind;
      pendingToken: string;
      expiresInSeconds: number;
      factors: readonly SecondFactor[];
      approval: DeviceApprovalPrompt | null;
      deviceKey: string | null;
    };

export interface DeviceApprovalPrompt {
  requestId: string;
  matchCode: number;
  expiresInSeconds: number;
}

function sessionKindFor(ctx: AuthRequestContext): SessionKind {
  return ctx.client === "mobile"
    ? SessionKind.mobile_bearer
    : SessionKind.web_cookie;
}

function secondFactorFor(method: TwoFactorMethod): readonly SecondFactor[] {
  return method === TwoFactorMethod.device_approval
    ? ["device_approval", "recovery_code"]
    : ["totp", "recovery_code"];
}

export async function requestEmailSignInCode(
  input: { email: string },
  ctx: AuthRequestContext,
): Promise<{ expiresInMinutes: number }> {
  const email = normalizeEmail(input.email);
  const subject = otpSubject.email(email);
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, role: true, status: true },
  });

  const eligible = user && canUseApp(user, ctx) ? user : null;

  const owner: OtpOwner = eligible
    ? { subject, userId: eligible.id }
    : { subject };

  const { code, expiresInMinutes } = await issueOtp(SIGN_IN_TARGET, owner);

  if (eligible) {
    enqueueOtpEmail(
      {
        channel: "email",
        purpose: "sign-in",
        to: email,
        name: eligible.name ?? email,
      },
      code,
      expiresInMinutes,
    )
      .then(() =>
        recordAuthEvent({
          type: "otp.sent",
          userId: eligible.id,
          method: AuthMethod.email_otp,
          ip: ctx.ip,
          userAgent: ctx.userAgent,
          metadata: { flow: "sign-in", client: ctx.client },
        }),
      )
      .catch(async (err: unknown) => {
        logger.error({ err }, "Sign-in OTP email could not be queued");
        await clearOtp(SIGN_IN_TARGET, subject).catch(() => undefined);
      });
  }

  return { expiresInMinutes };
}

export async function verifyEmailSignIn(
  input: { email: string; code: string },
  device: SignInDevice,
  ctx: AuthRequestContext,
): Promise<SignInResult> {
  const email = normalizeEmail(input.email);
  const subject = otpSubject.email(email);

  const result = await verifyOtp(SIGN_IN_TARGET, subject, input.code);

  if (!result.ok) {
    await recordAuthEvent({
      type: result.reason === "locked" ? "otp.locked" : "otp.failed",
      method: AuthMethod.email_otp,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      metadata: { flow: "sign-in", reason: result.reason, client: ctx.client },
    });
    throw invalidOtp(result.reason, result.attemptsLeft);
  }

  if (!result.userId) throw invalidOtp("invalid", 0);

  const user = await prisma.user.findUnique({
    where: { id: result.userId },
    select: PUBLIC_USER_SELECT,
  });

  if (!user || user.email !== email) throw invalidOtp("invalid", 0);

  if (!canUseApp(user, ctx)) {
    throw forbidden(
      "This account cannot use this app",
      "ROLE_NOT_ALLOWED_ON_CLIENT",
    );
  }

  let verifiedUser = user;
  if (!user.emailVerifiedAt) {
    const emailVerifiedAt = new Date();
    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerifiedAt },
    });
    await recordAuthEvent({
      type: "email.verified",
      userId: user.id,
      method: AuthMethod.email_otp,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
    });
    verifiedUser = { ...user, emailVerifiedAt };
  }

  return completePrimarySignIn({
    user: verifiedUser,
    method: AuthMethod.email_otp,
    device,
    ctx,
  });
}

export async function completePrimarySignIn(params: {
  user: PublicUser;
  method: AuthMethod;
  device: SignInDevice;
  ctx: AuthRequestContext;
  secondFactorSatisfied?: boolean;
}): Promise<SignInResult> {
  const { user, method, device, ctx } = params;
  const kind = sessionKindFor(ctx);
  const secondFactorDone =
    params.secondFactorSatisfied === true && user.twoFactorEnabled;

  const { device: resolved, newKey } = await resolveDevice({
    userId: user.id,
    platform: device.platform,
    presentedKey: device.key,
    name: device.name,
    userAgent: ctx.userAgent,
  });

  const usesDeviceApproval =
    user.twoFactorEnabled &&
    user.twoFactorMethod === TwoFactorMethod.device_approval;
  const trustedDeviceFactor =
    !secondFactorDone &&
    usesDeviceApproval &&
    resolved.status === DeviceStatus.trusted;
  const twoFactorVerified = secondFactorDone || trustedDeviceFactor;

  if (!twoFactorVerified && user.twoFactorEnabled && user.twoFactorMethod) {
    const factors = secondFactorFor(user.twoFactorMethod);
    const approval = usesDeviceApproval
      ? await createApprovalRequest(user.id, resolved.id, ctx)
      : null;
    const pending = await createPendingTwoFactor({
      userId: user.id,
      deviceId: resolved.id,
      sessionKind: kind,
      primaryMethod: method,
      allowedFactors: factors,
      approvalRequestId: approval?.id ?? null,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
    });
    if (approval) {
      await announceApprovalRequest({
        user,
        deviceId: resolved.id,
        device: {
          platform: resolved.platform,
          name: device.name ?? resolved.name,
        },
        request: approval,
        ctx,
      });
    }
    return {
      status: "two_factor_required",
      kind,
      pendingToken: pending.token,
      expiresInSeconds: pending.expiresInSeconds,
      factors,
      approval: approval
        ? {
            requestId: approval.id,
            matchCode: approval.matchCode,
            expiresInSeconds: DEVICE_APPROVAL_TTL_SECONDS,
          }
        : null,
      deviceKey: newKey,
    };
  }

  const session = await createSession({
    userId: user.id,
    role: user.role,
    deviceId: resolved.id,
    kind,
    authMethod: method,
    twoFactorVerified,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  });

  const lastLoginAt = new Date();
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt } });
  await recordAuthEvent({
    type: "login.succeeded",
    userId: user.id,
    method,
    deviceId: resolved.id,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    metadata: {
      flow: "sign-in",
      client: ctx.client,
      newDevice: newKey !== null,
      ...(secondFactorDone
        ? { secondFactor: method }
        : trustedDeviceFactor
          ? { secondFactor: "trusted_device" }
          : {}),
    },
  });

  notifyAdminSignIn(user, resolved.id);

  return {
    status: "authenticated",
    kind,
    user: { ...user, lastLoginAt },
    session,
    twoFactorSetupRequired:
      !twoFactorVerified &&
      TWO_FACTOR_REQUIRED_ROLES.has(user.role) &&
      !user.twoFactorEnabled,
    deviceKey: newKey,
  };
}
