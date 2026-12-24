import {
  DeviceApprovalStatus,
  DeviceStatus,
  OAuthProvider,
  UserRole,
  UserStatus,
} from "../../../generated/prisma/enums.ts";
import { logger } from "../../../lib/logger.ts";
import { prisma } from "../../../lib/prisma.ts";
import { redis } from "../../../lib/redis.ts";
import { deletePublicObjectLater } from "../../../lib/storage.ts";
import { PUBLIC_USER_SELECT, type PublicUser } from "../../users/types.ts";
import { ACCOUNT_DELETION_GRACE_DAYS } from "../config/auth-policy.ts";
import { authRedisKeys } from "../config/redis-keys.ts";
import type { AuthContext } from "../types.ts";
import {
  adminCannotSelfDelete,
  deletionAlreadyScheduled,
  noDeletionScheduled,
  shopOwnerCannotDelete,
  userNotFound,
} from "../utils/account-errors.ts";
import { revokeAppleToken } from "../utils/apple-tokens.ts";
import { recordAuthEvent } from "../utils/auth-events.ts";
import { decryptSecret } from "../utils/encryption.ts";
import { assertRecentAuth } from "../utils/recent-auth.ts";
import type { RequestMeta } from "../utils/request-context.ts";
import { queueSecurityEmail } from "../utils/security-email.ts";
import {
  forgetUserCachedSessions,
  revokeUserSessions,
} from "../utils/session.ts";
import { expirePendingApprovals } from "./device-approval.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

function deletedEmail(userId: string): string {
  return `deleted+${userId}@deleted.invalid`;
}

export interface DeleteAccountOptions {
  actor: "system" | "admin";
  actorId?: string | null;
  reason?: string | null;
  meta?: RequestMeta;
}

export type DeleteAccountResult = "deleted" | "already_deleted";

async function revokeAppleTokens(userId: string): Promise<void> {
  const accounts = await prisma.oAuthAccount.findMany({
    where: { userId, provider: OAuthProvider.apple },
    select: { refreshTokenEncrypted: true, keyVersion: true },
  });
  for (const account of accounts) {
    if (!account.refreshTokenEncrypted) continue;
    try {
      const refreshToken = decryptSecret(
        account.refreshTokenEncrypted,
        account.keyVersion,
      ).toString("utf8");
      await revokeAppleToken(refreshToken);
    } catch (err) {
      logger.warn(
        { err, userId },
        "Apple refresh token could not be revoked during account deletion",
      );
    }
  }
}

export async function deleteAccount(
  userId: string,
  options: DeleteAccountOptions,
): Promise<DeleteAccountResult> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      name: true,
      role: true,
      status: true,
      avatarKey: true,
      _count: { select: { ownedShops: true } },
    },
  });
  if (!user) throw userNotFound();
  if (user.status === UserStatus.deleted) return "already_deleted";
  if (user.role === UserRole.admin) throw adminCannotSelfDelete();
  if (user._count.ownedShops > 0) throw shopOwnerCannotDelete();

  await revokeAppleTokens(userId);

  const now = new Date();
  const deleted = await prisma.$transaction(async (tx) => {
    const claimed = await tx.user.updateMany({
      where: { id: userId, status: { not: UserStatus.deleted } },
      data: {
        email: deletedEmail(userId),
        name: null,
        phone: null,
        phoneVerifiedAt: null,
        emailVerifiedAt: null,
        passwordHash: null,
        passwordChangedAt: null,
        deletionScheduledAt: null,
        twoFactorEnabled: false,
        twoFactorMethod: null,
        avatarKey: null,
        notificationPreferences: {},
        locale: "fr",
        status: UserStatus.deleted,
        deletedAt: now,
      },
    });
    if (claimed.count === 0) return false;

    await tx.oAuthAccount.deleteMany({ where: { userId } });
    await tx.passkey.deleteMany({ where: { userId } });
    await tx.totpSecret.deleteMany({ where: { userId } });
    await tx.recoveryCode.deleteMany({ where: { userId } });
    await tx.userAddress.deleteMany({ where: { userId } });
    await tx.sellerProfile.updateMany({
      where: { userId },
      data: { legalName: null, rccmNumber: null, kycDecisionReason: null },
    });
    await tx.riderProfile.updateMany({
      where: { userId },
      data: {
        payoutPhone: null,
        payoutPhoneVerifiedAt: null,
        payoutOperator: null,
      },
    });
    await tx.deviceApprovalRequest.updateMany({
      where: { userId, status: DeviceApprovalStatus.pending },
      data: { status: DeviceApprovalStatus.expired },
    });
    await tx.device.updateMany({
      where: { userId, status: { not: DeviceStatus.revoked } },
      data: { status: DeviceStatus.revoked, revokedAt: now },
    });
    return true;
  });
  if (!deleted) return "already_deleted";

  if (user.avatarKey) {
    deletePublicObjectLater(user.avatarKey, {
      userId,
      reason: "account_deleted",
    });
  }

  await revokeUserSessions(userId, "account_deleted");
  await redis
    .del(
      authRedisKeys.emailChange(userId),
      authRedisKeys.twoFactorLock(userId),
      authRedisKeys.twoFactorFailures(userId),
    )
    .catch((err: unknown) => {
      logger.warn({ err, userId }, "Redis cleanup failed after deletion");
    });

  await recordAuthEvent({
    type: "account.deleted",
    userId,
    ip: options.meta?.ip ?? null,
    userAgent: options.meta?.userAgent ?? null,
    metadata: {
      by: options.actor,
      ...(options.actorId ? { actorId: options.actorId } : {}),
    },
  });
  queueSecurityEmail({
    template: "account-deleted",
    to: user.email,
    data: { name: user.name ?? user.email },
  });
  return "deleted";
}

export async function scheduleAccountDeletion(
  auth: AuthContext,
  input: { reason: string | null },
  meta: RequestMeta,
): Promise<{ deletionScheduledAt: Date }> {
  await assertRecentAuth(auth);

  const user = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: {
      email: true,
      name: true,
      role: true,
      deletionScheduledAt: true,
      _count: { select: { ownedShops: true } },
    },
  });
  if (!user) throw userNotFound();
  if (user.role === UserRole.admin) throw adminCannotSelfDelete();
  if (user._count.ownedShops > 0) throw shopOwnerCannotDelete();
  if (user.deletionScheduledAt) throw deletionAlreadyScheduled();

  const deletionScheduledAt = new Date(
    Date.now() + ACCOUNT_DELETION_GRACE_DAYS * DAY_MS,
  );
  const { count } = await prisma.user.updateMany({
    where: {
      id: auth.userId,
      status: UserStatus.active,
      deletionScheduledAt: null,
    },
    data: { deletionScheduledAt },
  });
  if (count === 0) throw deletionAlreadyScheduled();

  await expirePendingApprovals(auth.userId, {});
  const revokedSessions = await revokeUserSessions(
    auth.userId,
    "account_deletion_scheduled",
  );

  await recordAuthEvent({
    type: "account.deletion_scheduled",
    userId: auth.userId,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: {
      client: auth.client,
      revokedSessions,
      deletionScheduledAt: deletionScheduledAt.toISOString(),
      ...(input.reason ? { reason: input.reason } : {}),
    },
  });
  queueSecurityEmail({
    template: "account-deletion-scheduled",
    to: user.email,
    data: {
      name: user.name ?? user.email,
      deletionScheduledAt: deletionScheduledAt.toISOString(),
    },
  });

  return { deletionScheduledAt };
}

export async function restoreAccount(
  auth: AuthContext,
  meta: RequestMeta,
): Promise<{ user: PublicUser }> {
  const { count } = await prisma.user.updateMany({
    where: { id: auth.userId, deletionScheduledAt: { not: null } },
    data: { deletionScheduledAt: null },
  });
  if (count === 0) throw noDeletionScheduled();

  // The block is read from the cached session: drop it so it lifts at once.
  await forgetUserCachedSessions(auth.userId);

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: auth.userId },
    select: PUBLIC_USER_SELECT,
  });

  await recordAuthEvent({
    type: "account.restored",
    userId: auth.userId,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { client: auth.client },
  });
  queueSecurityEmail({
    template: "account-restored",
    to: user.email,
    data: { name: user.name ?? user.email },
  });

  return { user };
}
