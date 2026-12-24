import { enqueueEmail } from "../../../emails/enqueue.ts";
import type { Prisma } from "../../../generated/prisma/client.ts";
import { UserRole, UserStatus } from "../../../generated/prisma/enums.ts";
import { logger } from "../../../lib/logger.ts";
import { prisma } from "../../../lib/prisma.ts";
import { redis } from "../../../lib/redis.ts";
import { deletePublicObjectLater, publicUrl } from "../../../lib/storage.ts";
import { authRedisKeys } from "../../auth/config/redis-keys.ts";
import { deleteAccount } from "../../auth/services/account.ts";
import { expirePendingApprovals } from "../../auth/services/device-approval.ts";
import {
  SECURITY_EVENT_SELECT,
  toSecurityEventItem,
} from "../../auth/services/security-events.ts";
import type { AuthContext } from "../../auth/types.ts";
import { userNotFound } from "../../auth/utils/account-errors.ts";
import { recordAuthEvent } from "../../auth/utils/auth-events.ts";
import { untrustOtherDevices } from "../../auth/utils/device.ts";
import { assertRecentAuth } from "../../auth/utils/recent-auth.ts";
import type { RequestMeta } from "../../auth/utils/request-context.ts";
import { queueSecurityEmail } from "../../auth/utils/security-email.ts";
import { revokeUserSessions } from "../../auth/utils/session.ts";
import { twoFactorNotEnabled } from "../../auth/utils/two-factor-errors.ts";
import { listAddresses } from "../../users/services/addresses.ts";
import {
  avatarChangedMeanwhile,
  avatarNotSet,
} from "../../users/utils/user-errors.ts";
import { recordAdminAction, type AdminActionInput } from "../utils/audit.ts";
import {
  alreadySuspended,
  cannotTargetAdmin,
  cannotTargetSelf,
  notSuspended,
  userDeleted,
} from "../utils/user-errors.ts";
import type { ListUsersQuery } from "../validations/users.ts";

export interface ResetTwoFactorInput {
  actorId: string | null;
  reason: string | null;
  operator?: string;
  sessionId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}

export async function resetTwoFactor(
  userId: string,
  input: ResetTwoFactorInput,
): Promise<{ revokedSessions: number }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, name: true, twoFactorMethod: true },
  });
  if (!user) throw userNotFound();
  const previousMethod = user.twoFactorMethod ?? "none";

  await prisma.$transaction(async (tx) => {
    await tx.totpSecret.deleteMany({ where: { userId } });
    await tx.recoveryCode.deleteMany({ where: { userId } });
    await tx.user.update({
      where: { id: userId },
      data: { twoFactorEnabled: false, twoFactorMethod: null },
    });
    await untrustOtherDevices(userId, null, tx);
    await recordAdminAction(
      {
        actorUserId: input.actorId,
        action: "two_factor.reset_by_operator",
        targetType: "user",
        targetId: userId,
        reason: input.reason,
        sessionId: input.sessionId ?? null,
        ip: input.ip ?? null,
        userAgent: input.userAgent ?? null,
        metadata: {
          previousMethod,
          ...(input.operator ? { operator: input.operator } : {}),
        },
      },
      tx,
    );
  });

  await expirePendingApprovals(userId, {});
  const revokedSessions = await revokeUserSessions(userId, "two_factor_reset");
  await redis.del(
    authRedisKeys.twoFactorLock(userId),
    authRedisKeys.twoFactorFailures(userId),
  );

  await recordAuthEvent({
    type: "two_factor.reset",
    userId,
    metadata: {
      source: input.actorId ? "admin" : "script",
      revokedSessions,
      previousMethod,
      ...(input.operator ? { operator: input.operator } : {}),
    },
  });

  await enqueueEmail({
    template: "two-factor-reset",
    to: user.email,
    data: { name: user.name ?? user.email },
  }).catch((err: unknown) => {
    logger.error({ err }, "Two-factor reset email could not be queued");
  });

  return { revokedSessions };
}

const ADMIN_USER_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  status: true,
  twoFactorEnabled: true,
  createdAt: true,
  lastLoginAt: true,
  deletionScheduledAt: true,
  avatarKey: true,
} as const;

function withAvatarUrl<T extends { avatarKey: string | null }>(row: T) {
  const { avatarKey, ...user } = row;
  return { ...user, avatarUrl: publicUrl(avatarKey) };
}

export async function listUsers(query: ListUsersQuery) {
  const where: Prisma.UserWhereInput = {
    ...(query.role ? { role: query.role } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.createdFrom || query.createdTo
      ? {
          createdAt: {
            ...(query.createdFrom ? { gte: query.createdFrom } : {}),
            ...(query.createdTo ? { lte: query.createdTo } : {}),
          },
        }
      : {}),
    ...(query.phoneVerified === null
      ? {}
      : { phoneVerifiedAt: query.phoneVerified ? { not: null } : null }),
    ...(query.q
      ? {
          OR: [
            { email: { contains: query.q, mode: "insensitive" as const } },
            { name: { contains: query.q, mode: "insensitive" as const } },
            { phone: { contains: query.q } },
          ],
        }
      : {}),
  };

  const rows = await prisma.user.findMany({
    where,
    select: ADMIN_USER_SELECT,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });

  const items = rows.slice(0, query.limit).map(withAvatarUrl);
  return {
    items,
    nextCursor: rows.length > query.limit ? (items.at(-1)?.id ?? null) : null,
  };
}

export async function getUserDetail(id: string) {
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      ...ADMIN_USER_SELECT,
      locale: true,
      twoFactorMethod: true,
      passwordHash: true,
      _count: { select: { passkeys: true } },
      oauthAccounts: { select: { provider: true } },
      sellerProfile: {
        select: {
          businessType: true,
          legalName: true,
          rccmNumber: true,
          kycStatus: true,
          kycSubmittedAt: true,
          kycReviewedAt: true,
          kycReviewedById: true,
          kycDecisionReason: true,
          createdAt: true,
          updatedAt: true,
        },
      },
      riderProfile: {
        select: {
          payoutPhone: true,
          payoutPhoneVerifiedAt: true,
          payoutOperator: true,
          vehicleType: true,
          createdAt: true,
          updatedAt: true,
        },
      },
    },
  });
  if (!user) throw userNotFound();

  const now = new Date();
  const [sessions, devices, events, addresses] = await Promise.all([
    prisma.session.findMany({
      where: { userId: id, revokedAt: null, expiresAt: { gt: now } },
      select: {
        id: true,
        kind: true,
        authMethod: true,
        ip: true,
        userAgent: true,
        lastActiveAt: true,
        createdAt: true,
        expiresAt: true,
      },
      orderBy: { lastActiveAt: "desc" },
    }),
    prisma.device.findMany({
      where: { userId: id },
      select: {
        id: true,
        name: true,
        platform: true,
        status: true,
        trustMethod: true,
        lastSeenAt: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.authEvent.findMany({
      where: { userId: id },
      select: SECURITY_EVENT_SELECT,
      orderBy: { id: "desc" },
      take: 50,
    }),
    listAddresses(id),
  ]);

  const {
    passwordHash,
    _count,
    oauthAccounts,
    twoFactorMethod,
    sellerProfile,
    riderProfile,
    ...profile
  } = user;
  return {
    user: withAvatarUrl(profile),
    signInMethods: {
      passwordSet: passwordHash !== null,
      passkeys: _count.passkeys,
      providers: oauthAccounts.map((account) => account.provider),
      twoFactorEnabled: profile.twoFactorEnabled,
      twoFactorMethod,
    },
    addresses,
    sellerProfile,
    riderProfile,
    sessions,
    devices,
    events: events.map(toSecurityEventItem),
  };
}

async function loadTarget(auth: AuthContext, id: string) {
  if (id === auth.userId) throw cannotTargetSelf();
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      status: true,
      twoFactorEnabled: true,
      avatarKey: true,
    },
  });
  if (!user) throw userNotFound();
  if (user.role === UserRole.admin) throw cannotTargetAdmin();
  if (user.status === UserStatus.deleted) throw userDeleted();
  return user;
}

function audit(
  auth: AuthContext,
  meta: RequestMeta,
  action: AdminActionInput["action"],
  targetId: string,
  reason: string,
  metadata?: Prisma.InputJsonObject,
): AdminActionInput {
  return {
    actorUserId: auth.userId,
    action,
    targetType: "user",
    targetId,
    reason,
    sessionId: auth.sessionId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    ...(metadata ? { metadata } : {}),
  };
}

async function adminSummary(id: string) {
  const row = await prisma.user.findUniqueOrThrow({
    where: { id },
    select: ADMIN_USER_SELECT,
  });
  return withAvatarUrl(row);
}

export async function suspendUser(
  auth: AuthContext,
  id: string,
  reason: string,
  meta: RequestMeta,
) {
  const target = await loadTarget(auth, id);
  if (target.status === UserStatus.suspended) throw alreadySuspended();

  await prisma.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({
      where: { id, status: UserStatus.active },
      data: { status: UserStatus.suspended },
    });
    if (count === 0) throw alreadySuspended();
    await recordAdminAction(
      audit(auth, meta, "user.suspended", id, reason),
      tx,
    );
  });

  await expirePendingApprovals(id, {});
  const revokedSessions = await revokeUserSessions(id, "account_suspended");
  await recordAuthEvent({
    type: "account.suspended",
    userId: id,
    metadata: { by: "admin", revokedSessions },
  });
  queueSecurityEmail({
    template: "account-suspended",
    to: target.email,
    data: { name: target.name ?? target.email },
  });

  return { user: await adminSummary(id), revokedSessions };
}

export async function reactivateUser(
  auth: AuthContext,
  id: string,
  reason: string,
  meta: RequestMeta,
) {
  const target = await loadTarget(auth, id);
  if (target.status !== UserStatus.suspended) throw notSuspended();

  await prisma.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({
      where: { id, status: UserStatus.suspended },
      data: { status: UserStatus.active },
    });
    if (count === 0) throw notSuspended();
    await recordAdminAction(
      audit(auth, meta, "user.reactivated", id, reason),
      tx,
    );
  });

  await recordAuthEvent({
    type: "account.reactivated",
    userId: id,
    metadata: { by: "admin" },
  });
  queueSecurityEmail({
    template: "account-reactivated",
    to: target.email,
    data: { name: target.name ?? target.email },
  });

  return { user: await adminSummary(id) };
}

export async function adminRemoveAvatar(
  auth: AuthContext,
  id: string,
  reason: string,
  meta: RequestMeta,
) {
  const target = await loadTarget(auth, id);
  const { avatarKey } = target;
  if (!avatarKey) throw avatarNotSet();

  await prisma.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({
      where: { id, avatarKey },
      data: { avatarKey: null },
    });
    if (count === 0) throw avatarChangedMeanwhile();
    await recordAdminAction(
      audit(auth, meta, "user.avatar_removed", id, reason),
      tx,
    );
  });

  deletePublicObjectLater(avatarKey, {
    userId: id,
    reason: "avatar_removed_by_admin",
  });
  queueSecurityEmail({
    template: "avatar-removed",
    to: target.email,
    data: { name: target.name ?? target.email },
  });

  return { user: await adminSummary(id) };
}

export async function adminDeleteUser(
  auth: AuthContext,
  id: string,
  reason: string,
  meta: RequestMeta,
): Promise<void> {
  await assertRecentAuth(auth);
  await loadTarget(auth, id);
  await deleteAccount(id, {
    actor: "admin",
    actorId: auth.userId,
    reason,
    meta,
  });
  await recordAdminAction(audit(auth, meta, "user.deleted", id, reason));
}

export async function adminRevokeSessions(
  auth: AuthContext,
  id: string,
  reason: string,
  meta: RequestMeta,
): Promise<{ revoked: number }> {
  await loadTarget(auth, id);
  const revoked = await revokeUserSessions(id, "admin");
  await recordAdminAction(
    audit(auth, meta, "user.sessions_revoked", id, reason, {
      revokedSessions: revoked,
    }),
  );
  await recordAuthEvent({
    type: "session.revoked",
    userId: id,
    metadata: { scope: "admin", count: revoked },
  });
  return { revoked };
}

export async function adminResetTwoFactor(
  auth: AuthContext,
  id: string,
  reason: string,
  meta: RequestMeta,
): Promise<{ revokedSessions: number }> {
  await assertRecentAuth(auth);
  const target = await loadTarget(auth, id);
  if (!target.twoFactorEnabled) throw twoFactorNotEnabled();
  return resetTwoFactor(id, {
    actorId: auth.userId,
    reason,
    sessionId: auth.sessionId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
}
