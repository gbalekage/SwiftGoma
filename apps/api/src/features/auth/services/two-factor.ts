import { forbidden, unauthorized } from "../../../errors/app-error.ts";
import { Prisma } from "../../../generated/prisma/client.ts";
import {
  DeviceStatus,
  DeviceTrustMethod,
  SessionKind,
  TwoFactorMethod,
} from "../../../generated/prisma/enums.ts";
import { prisma } from "../../../lib/prisma.ts";
import { joinTrustedRoom, leaveTrustedRoom } from "../../../lib/realtime.ts";
import { deviceNotTrusted } from "../utils/device-errors.ts";
import { validationError } from "../validations/common.ts";
import {
  assertDeviceApprovalAvailable,
  expirePendingApprovals,
} from "./device-approval.ts";
import { PUBLIC_USER_SELECT, type PublicUser } from "../../users/types.ts";
import {
  TWO_FACTOR_POLICY,
  TWO_FACTOR_REQUIRED_ROLES,
} from "../config/auth-policy.ts";
import type { AuthContext } from "../types.ts";
import { canUseApp } from "../utils/access.ts";
import { recordAuthEvent } from "../utils/auth-events.ts";
import { markDeviceTrusted, untrustOtherDevices } from "../utils/device.ts";
import { decryptSecret, encryptSecret } from "../utils/encryption.ts";
import {
  consumePendingTwoFactor,
  readPendingTwoFactor,
  recordPendingTwoFactorFailure,
} from "../utils/pending-two-factor.ts";
import {
  generateRecoveryCodes,
  hashRecoveryCode,
  isRecoveryCodeFormat,
} from "../utils/recovery-codes.ts";
import type {
  AuthRequestContext,
  RequestMeta,
} from "../utils/request-context.ts";
import {
  notifyAdminSignIn,
  queueSecurityEmail,
} from "../utils/security-email.ts";
import {
  createSession,
  forgetCachedSession,
  revokeUserSessions,
  setSessionTwoFactorVerified,
} from "../utils/session.ts";
import {
  base32Encode,
  generateTotpSecret,
  totpUri,
  verifyTotp,
} from "../utils/totp.ts";
import {
  invalidTwoFactorCode,
  twoFactorAlreadyEnabled,
  twoFactorClientMismatch,
  twoFactorFactorNotAllowed,
  twoFactorLocked,
  twoFactorNotEnabled,
  twoFactorPendingInvalid,
  twoFactorRequiredForRole,
  twoFactorSetupExpired,
  twoFactorSetupNotStarted,
} from "../utils/two-factor-errors.ts";
import { assertRecentAuth } from "../utils/recent-auth.ts";
import {
  assertNotLocked,
  clearFailures,
  recordFailure,
} from "../utils/two-factor-lock.ts";
import type { SignInResult } from "./sign-in.ts";

// ─── Types ───

export type TwoFactorCodeMethod = "totp" | "recovery_code";

export interface TotpSetupResult {
  totpUri: string;
  secret: string;
  expiresInSeconds: number;
}

export interface PendingTwoFactorInput {
  pendingToken: string;
  method: TwoFactorCodeMethod;
  code: string;
}

export interface PendingTwoFactorResult {
  result: SignInResult;
  recoveryCodesRemaining: number | null;
}

export interface TwoFactorStatus {
  enabled: boolean;
  method: TwoFactorMethod | null;
  required: boolean;
  recoveryCodesRemaining: number;
}

type CheckedCode =
  | { method: "totp"; step: number }
  | { method: "recovery_code"; codeId: string };

const TRUST_METHOD: Record<TwoFactorCodeMethod, DeviceTrustMethod> = {
  totp: DeviceTrustMethod.totp,
  recovery_code: DeviceTrustMethod.recovery_code,
};

// ─── Helpers ───

const sessionInvalid = () =>
  unauthorized("Session expired or revoked", "SESSION_INVALID");

function displayName(user: { name: string | null; email: string }): string {
  return user.name ?? user.email;
}

function sessionKindFor(ctx: AuthRequestContext): SessionKind {
  return ctx.client === "mobile"
    ? SessionKind.mobile_bearer
    : SessionKind.web_cookie;
}

function codeMethod(code: string): TwoFactorCodeMethod {
  return /^\d{6}$/.test(code.replace(/\s/g, "")) ? "totp" : "recovery_code";
}

async function checkTotpCode(
  userId: string,
  code: string,
): Promise<number | null> {
  const row = await prisma.totpSecret.findUnique({
    where: { userId },
    select: {
      secretEncrypted: true,
      keyVersion: true,
      confirmedAt: true,
      lastUsedStep: true,
    },
  });
  if (!row?.confirmedAt) return null;
  const secret = decryptSecret(row.secretEncrypted, row.keyVersion);
  return verifyTotp(secret, code, row.lastUsedStep);
}

async function findUnusedRecoveryCode(
  userId: string,
  code: string,
): Promise<string | null> {
  if (!isRecoveryCodeFormat(code)) return null;
  const row = await prisma.recoveryCode.findFirst({
    where: { userId, codeHash: hashRecoveryCode(code), usedAt: null },
    select: { id: true },
  });
  return row?.id ?? null;
}

async function checkCode(
  userId: string,
  method: TwoFactorCodeMethod,
  code: string,
): Promise<CheckedCode | null> {
  if (method === "totp") {
    const step = await checkTotpCode(userId, code);
    return step === null ? null : { method, step };
  }
  const codeId = await findUnusedRecoveryCode(userId, code);
  return codeId ? { method, codeId } : null;
}

async function claimTotpStep(
  db: Prisma.TransactionClient,
  userId: string,
  step: number,
): Promise<boolean> {
  const { count } = await db.totpSecret.updateMany({
    where: {
      userId,
      confirmedAt: { not: null },
      OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }],
    },
    data: { lastUsedStep: step },
  });
  return count === 1;
}

async function claimRecoveryCode(
  db: Prisma.TransactionClient,
  codeId: string,
): Promise<boolean> {
  const { count } = await db.recoveryCode.updateMany({
    where: { id: codeId, usedAt: null },
    data: { usedAt: new Date() },
  });
  return count === 1;
}

function claimCode(
  db: Prisma.TransactionClient,
  userId: string,
  checked: CheckedCode,
): Promise<boolean> {
  return checked.method === "totp"
    ? claimTotpStep(db, userId, checked.step)
    : claimRecoveryCode(db, checked.codeId);
}

async function failUserCode(
  userId: string,
  meta: RequestMeta,
  flow: string,
  method: TwoFactorCodeMethod,
): Promise<never> {
  const lock = await recordFailure(userId, meta);
  await recordAuthEvent({
    type: "two_factor.failed",
    userId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { flow, method },
  });
  if (lock.locked) throw twoFactorLocked(TWO_FACTOR_POLICY.userLockSeconds);
  throw invalidTwoFactorCode(lock.failuresLeft);
}

async function stopTrustedNotifications(
  userId: string,
  deviceIds: readonly string[],
): Promise<void> {
  if (deviceIds.length === 0) return;
  const sessions = await prisma.session.findMany({
    where: { deviceId: { in: [...deviceIds] }, revokedAt: null },
    select: { id: true },
  });
  leaveTrustedRoom(
    sessions.map((session) => session.id),
    userId,
  );
}

async function failPendingCode(
  userId: string,
  ctx: AuthRequestContext,
  method: TwoFactorCodeMethod,
  attemptsLeft: number,
  reason: "invalid" | "replayed",
): Promise<never> {
  const lock = await recordFailure(userId, ctx);
  await recordAuthEvent({
    type: "two_factor.failed",
    userId,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    metadata: { flow: "sign-in", method, reason, client: ctx.client },
  });
  if (lock.locked) throw twoFactorLocked(TWO_FACTOR_POLICY.userLockSeconds);
  throw invalidTwoFactorCode(attemptsLeft);
}

// ─── Setup ───

export async function startTotpSetup(
  auth: AuthContext,
  meta: RequestMeta,
): Promise<TotpSetupResult> {
  const user = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: { email: true, twoFactorEnabled: true },
  });
  if (!user) throw sessionInvalid();
  if (user.twoFactorEnabled) throw twoFactorAlreadyEnabled();
  await assertRecentAuth(auth);

  const secret = generateTotpSecret();
  const encrypted = encryptSecret(secret);
  const fields = {
    secretEncrypted: Uint8Array.from(encrypted.data),
    keyVersion: encrypted.keyVersion,
    confirmedAt: null,
    lastUsedStep: null,
    createdAt: new Date(),
  };

  const replaced = await prisma.totpSecret.updateMany({
    where: { userId: auth.userId, confirmedAt: null },
    data: fields,
  });
  if (replaced.count === 0) {
    try {
      await prisma.totpSecret.create({
        data: { userId: auth.userId, ...fields },
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        throw twoFactorAlreadyEnabled();
      }
      throw err;
    }
  }

  await recordAuthEvent({
    type: "two_factor.setup_started",
    userId: auth.userId,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { method: "totp", client: auth.client },
  });

  return {
    totpUri: totpUri(secret, user.email),
    secret: base32Encode(secret),
    expiresInSeconds: TWO_FACTOR_POLICY.setupTtlSeconds,
  };
}

export async function confirmTotpSetup(
  auth: AuthContext,
  code: string,
  meta: RequestMeta,
): Promise<{ recoveryCodes: string[]; user: PublicUser }> {
  const record = await prisma.totpSecret.findUnique({
    where: { userId: auth.userId },
    select: {
      secretEncrypted: true,
      keyVersion: true,
      confirmedAt: true,
      createdAt: true,
    },
  });
  if (!record || record.confirmedAt) throw twoFactorSetupNotStarted();
  if (
    Date.now() - record.createdAt.getTime() >
    TWO_FACTOR_POLICY.setupTtlSeconds * 1000
  ) {
    throw twoFactorSetupExpired();
  }

  const secret = decryptSecret(record.secretEncrypted, record.keyVersion);
  const step = verifyTotp(secret, code, null);
  if (step === null) {
    await recordAuthEvent({
      type: "two_factor.failed",
      userId: auth.userId,
      deviceId: auth.deviceId,
      ip: meta.ip,
      userAgent: meta.userAgent,
      metadata: { flow: "setup", method: "totp" },
    });
    throw invalidTwoFactorCode();
  }

  const recoveryCodes = generateRecoveryCodes();
  const now = new Date();

  const { user, tokenHash } = await prisma.$transaction(async (tx) => {
    const confirmed = await tx.totpSecret.updateMany({
      where: {
        userId: auth.userId,
        confirmedAt: null,
        createdAt: record.createdAt,
      },
      data: { confirmedAt: now, lastUsedStep: step },
    });
    if (confirmed.count === 0) throw twoFactorSetupNotStarted();

    const updatedUser = await tx.user.update({
      where: { id: auth.userId },
      data: { twoFactorEnabled: true, twoFactorMethod: TwoFactorMethod.totp },
      select: PUBLIC_USER_SELECT,
    });

    await tx.recoveryCode.deleteMany({ where: { userId: auth.userId } });
    await tx.recoveryCode.createMany({
      data: recoveryCodes.hashes.map((codeHash) => ({
        userId: auth.userId,
        codeHash,
      })),
    });

    const currentTokenHash = await setSessionTwoFactorVerified(
      auth.sessionId,
      tx,
    );
    await markDeviceTrusted(auth.deviceId, DeviceTrustMethod.totp, null, tx);

    return { user: updatedUser, tokenHash: currentTokenHash };
  });

  await forgetCachedSession(tokenHash);
  await revokeUserSessions(auth.userId, "two_factor_enabled", {
    exceptSessionId: auth.sessionId,
  });

  const eventBase = {
    userId: auth.userId,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  };
  await recordAuthEvent({
    ...eventBase,
    type: "two_factor.enabled",
    metadata: { method: "totp", client: auth.client },
  });
  await recordAuthEvent({
    ...eventBase,
    type: "recovery_codes.generated",
    metadata: { count: recoveryCodes.codes.length, reason: "enabled" },
  });

  queueSecurityEmail({
    template: "two-factor-enabled",
    to: user.email,
    data: { name: displayName(user) },
  });

  return { recoveryCodes: recoveryCodes.codes, user };
}

export async function enableDeviceApproval(
  auth: AuthContext,
  meta: RequestMeta,
): Promise<{ recoveryCodes: string[]; user: PublicUser }> {
  assertDeviceApprovalAvailable(auth);
  const current = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: { twoFactorEnabled: true },
  });
  if (!current) throw sessionInvalid();
  if (current.twoFactorEnabled) throw twoFactorAlreadyEnabled();
  await assertRecentAuth(auth);

  const recoveryCodes = generateRecoveryCodes();

  const { user, tokenHash, untrustedIds } = await prisma.$transaction(async (tx) => {
    const enabled = await tx.user.updateMany({
      where: { id: auth.userId, twoFactorEnabled: false },
      data: {
        twoFactorEnabled: true,
        twoFactorMethod: TwoFactorMethod.device_approval,
      },
    });
    if (enabled.count === 0) throw twoFactorAlreadyEnabled();

    await markDeviceTrusted(
      auth.deviceId,
      DeviceTrustMethod.device_approval,
      null,
      tx,
    );
    const untrusted = await untrustOtherDevices(auth.userId, auth.deviceId, tx);
    await tx.totpSecret.deleteMany({
      where: { userId: auth.userId, confirmedAt: null },
    });
    await tx.recoveryCode.deleteMany({ where: { userId: auth.userId } });
    await tx.recoveryCode.createMany({
      data: recoveryCodes.hashes.map((codeHash) => ({
        userId: auth.userId,
        codeHash,
      })),
    });

    const currentTokenHash = await setSessionTwoFactorVerified(
      auth.sessionId,
      tx,
    );
    const updatedUser = await tx.user.findUniqueOrThrow({
      where: { id: auth.userId },
      select: PUBLIC_USER_SELECT,
    });
    return {
      user: updatedUser,
      tokenHash: currentTokenHash,
      untrustedIds: untrusted,
    };
  });

  await forgetCachedSession(tokenHash);
  await stopTrustedNotifications(auth.userId, untrustedIds);
  await revokeUserSessions(auth.userId, "two_factor_enabled", {
    exceptSessionId: auth.sessionId,
  });
  joinTrustedRoom(auth.sessionId, auth.userId);

  const eventBase = {
    userId: auth.userId,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  };
  await recordAuthEvent({
    ...eventBase,
    type: "two_factor.enabled",
    metadata: {
      method: "device_approval",
      client: auth.client,
      untrustedDevices: untrustedIds.length,
    },
  });
  await recordAuthEvent({
    ...eventBase,
    type: "recovery_codes.generated",
    metadata: { count: recoveryCodes.codes.length, reason: "enabled" },
  });

  queueSecurityEmail({
    template: "two-factor-enabled",
    to: user.email,
    data: { name: displayName(user), method: "device_approval" },
  });

  return { recoveryCodes: recoveryCodes.codes, user };
}

// ─── Sign-in second step ───

export async function verifyPendingTwoFactor(
  input: PendingTwoFactorInput,
  ctx: AuthRequestContext,
): Promise<PendingTwoFactorResult> {
  const record = await readPendingTwoFactor(input.pendingToken);
  if (!record) throw twoFactorPendingInvalid();
  if (sessionKindFor(ctx) !== record.sessionKind) {
    throw twoFactorClientMismatch();
  }
  if (!record.allowedFactors.includes(input.method)) {
    throw twoFactorFactorNotAllowed();
  }
  await assertNotLocked(record.userId);

  const user = await prisma.user.findUnique({
    where: { id: record.userId },
    select: PUBLIC_USER_SELECT,
  });
  if (!user) throw twoFactorPendingInvalid();
  if (!canUseApp(user, ctx)) {
    throw forbidden(
      "This account cannot use this app",
      "ROLE_NOT_ALLOWED_ON_CLIENT",
    );
  }
  if (!user.twoFactorEnabled) throw twoFactorPendingInvalid();

  const checked = await checkCode(user.id, input.method, input.code);
  if (!checked) {
    const { attemptsLeft } = await recordPendingTwoFactorFailure(
      input.pendingToken,
    );
    return failPendingCode(user.id, ctx, input.method, attemptsLeft, "invalid");
  }

  const consumed = await consumePendingTwoFactor(input.pendingToken);
  if (!consumed) throw twoFactorPendingInvalid();

  const now = new Date();
  const session = await prisma.$transaction(async (tx) => {
    if (!(await claimCode(tx, user.id, checked))) return null;

    const created = await createSession(
      {
        userId: user.id,
        role: user.role,
        deviceId: consumed.deviceId,
        kind: consumed.sessionKind,
        authMethod: consumed.primaryMethod,
        twoFactorVerified: true,
        ip: ctx.ip,
        userAgent: ctx.userAgent,
      },
      tx,
    );
    await markDeviceTrusted(
      consumed.deviceId,
      TRUST_METHOD[checked.method],
      null,
      tx,
    );
    await tx.user.update({
      where: { id: user.id },
      data: { lastLoginAt: now },
    });
    return created;
  });

  if (!session) {
    return failPendingCode(user.id, ctx, checked.method, 0, "replayed");
  }

  await clearFailures(user.id);
  if (consumed.approvalRequestId) {
    await expirePendingApprovals(user.id, { id: consumed.approvalRequestId });
  }

  const eventBase = {
    userId: user.id,
    deviceId: consumed.deviceId,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  };
  await recordAuthEvent({
    ...eventBase,
    type: "two_factor.succeeded",
    metadata: { method: checked.method, client: ctx.client },
  });
  await recordAuthEvent({
    ...eventBase,
    type: "login.succeeded",
    method: consumed.primaryMethod,
    metadata: {
      flow: "two-factor",
      client: ctx.client,
      secondFactor: checked.method,
    },
  });

  notifyAdminSignIn(user, consumed.deviceId);

  let recoveryCodesRemaining: number | null = null;
  if (checked.method === "recovery_code") {
    recoveryCodesRemaining = await prisma.recoveryCode.count({
      where: { userId: user.id, usedAt: null },
    });
    await recordAuthEvent({
      ...eventBase,
      type: "recovery_code.used",
      metadata: { remaining: recoveryCodesRemaining },
    });
    queueSecurityEmail({
      template: "recovery-code-used",
      to: user.email,
      data: {
        name: displayName(user),
        remaining: recoveryCodesRemaining,
        low:
          recoveryCodesRemaining <= TWO_FACTOR_POLICY.recoveryCodesLowThreshold,
      },
    });
  }

  return {
    result: {
      status: "authenticated",
      kind: consumed.sessionKind,
      user: { ...user, lastLoginAt: now },
      session,
      twoFactorSetupRequired: false,
      deviceKey: null,
    },
    recoveryCodesRemaining,
  };
}

// ─── Management ───

export async function getTwoFactorStatus(
  userId: string,
): Promise<TwoFactorStatus> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, twoFactorEnabled: true, twoFactorMethod: true },
  });
  if (!user) throw sessionInvalid();

  const recoveryCodesRemaining = user.twoFactorEnabled
    ? await prisma.recoveryCode.count({ where: { userId, usedAt: null } })
    : 0;

  return {
    enabled: user.twoFactorEnabled,
    method: user.twoFactorMethod,
    required: TWO_FACTOR_REQUIRED_ROLES.has(user.role),
    recoveryCodesRemaining,
  };
}

export async function regenerateRecoveryCodes(
  auth: AuthContext,
  code: string,
  meta: RequestMeta,
): Promise<{ recoveryCodes: string[] }> {
  const user = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: { twoFactorEnabled: true },
  });
  if (!user) throw sessionInvalid();
  if (!user.twoFactorEnabled) throw twoFactorNotEnabled();
  await assertNotLocked(auth.userId);

  const step = await checkTotpCode(auth.userId, code);
  if (step === null) {
    return failUserCode(auth.userId, meta, "regenerate", "totp");
  }

  const recoveryCodes = generateRecoveryCodes();
  const claimed = await prisma.$transaction(async (tx) => {
    if (!(await claimTotpStep(tx, auth.userId, step))) return false;
    await tx.recoveryCode.deleteMany({ where: { userId: auth.userId } });
    await tx.recoveryCode.createMany({
      data: recoveryCodes.hashes.map((codeHash) => ({
        userId: auth.userId,
        codeHash,
      })),
    });
    return true;
  });
  if (!claimed) return failUserCode(auth.userId, meta, "regenerate", "totp");

  await clearFailures(auth.userId);
  await recordAuthEvent({
    type: "recovery_codes.generated",
    userId: auth.userId,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { count: recoveryCodes.codes.length, reason: "regenerated" },
  });

  return { recoveryCodes: recoveryCodes.codes };
}

export async function disableTwoFactor(
  auth: AuthContext,
  code: string | null,
  meta: RequestMeta,
): Promise<{ user: PublicUser }> {
  const user = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: PUBLIC_USER_SELECT,
  });
  if (!user) throw sessionInvalid();
  if (TWO_FACTOR_REQUIRED_ROLES.has(user.role)) {
    throw twoFactorRequiredForRole();
  }
  if (!user.twoFactorEnabled) throw twoFactorNotEnabled();
  await assertNotLocked(auth.userId);

  let checked: CheckedCode | null = null;
  if (code === null) {
    if (user.twoFactorMethod !== TwoFactorMethod.device_approval) {
      throw validationError([{ field: "code", message: "Required" }]);
    }
    const device = await prisma.device.findUnique({
      where: { id: auth.deviceId },
      select: { status: true },
    });
    if (device?.status !== DeviceStatus.trusted) throw deviceNotTrusted();
    await assertRecentAuth(auth);
  } else {
    const submitted = codeMethod(code);
    checked = await checkCode(auth.userId, submitted, code);
    if (!checked) return failUserCode(auth.userId, meta, "disable", submitted);
  }
  const claim = checked;
  const method = claim?.method ?? "trusted_device";

  const disabled = await prisma.$transaction(async (tx) => {
    if (claim && !(await claimCode(tx, auth.userId, claim))) return null;
    await tx.totpSecret.deleteMany({ where: { userId: auth.userId } });
    await tx.recoveryCode.deleteMany({ where: { userId: auth.userId } });
    const user = await tx.user.update({
      where: { id: auth.userId },
      data: { twoFactorEnabled: false, twoFactorMethod: null },
      select: PUBLIC_USER_SELECT,
    });
    const untrustedIds = await untrustOtherDevices(
      auth.userId,
      auth.deviceId,
      tx,
    );
    return { user, untrustedIds };
  });
  if (!disabled) {
    return failUserCode(
      auth.userId,
      meta,
      "disable",
      claim?.method ?? "recovery_code",
    );
  }

  const updated = disabled.user;
  await stopTrustedNotifications(auth.userId, disabled.untrustedIds);
  await expirePendingApprovals(auth.userId, {});
  await revokeUserSessions(auth.userId, "two_factor_disabled", {
    exceptSessionId: auth.sessionId,
  });
  await clearFailures(auth.userId);
  await recordAuthEvent({
    type: "two_factor.disabled",
    userId: auth.userId,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { method, untrustedDevices: disabled.untrustedIds.length },
  });

  queueSecurityEmail({
    template: "two-factor-disabled",
    to: updated.email,
    data: { name: displayName(updated) },
  });

  return { user: updated };
}
