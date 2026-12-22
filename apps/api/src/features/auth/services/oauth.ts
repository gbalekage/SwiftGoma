import { forbidden } from "../../../errors/app-error.ts";
import { Prisma } from "../../../generated/prisma/client.ts";
import {
  AuthMethod,
  OAuthProvider,
  UserRole,
} from "../../../generated/prisma/enums.ts";
import { logger } from "../../../lib/logger.ts";
import { prisma } from "../../../lib/prisma.ts";
import { PUBLIC_USER_SELECT, type PublicUser } from "../../users/types.ts";
import { OAUTH_ALLOWED_CLIENTS } from "../config/auth-policy.ts";
import type { AuthContext } from "../types.ts";
import { canUseApp } from "../utils/access.ts";
import { exchangeAppleCode, revokeAppleToken } from "../utils/apple-tokens.ts";
import { recordAuthEvent } from "../utils/auth-events.ts";
import { decryptSecret, encryptSecret } from "../utils/encryption.ts";
import { normalizeEmail } from "../utils/identifiers.ts";
import {
  accountNotFound,
  oauthAccountInUse,
  oauthEmailMissing,
  oauthEmailUnverified,
  oauthLinkRequired,
  oauthProviderAlreadyLinked,
  oauthProviderNotAllowed,
  oauthProviderNotLinked,
} from "../utils/oauth-errors.ts";
import type { OAuthProfile } from "../utils/oauth-tokens.ts";
import type {
  AuthRequestContext,
  RequestMeta,
} from "../utils/request-context.ts";
import { queueSecurityEmail } from "../utils/security-email.ts";
import { assertRecentAuth } from "../utils/recent-auth.ts";
import {
  completePrimarySignIn,
  type SignInDevice,
  type SignInResult,
} from "./sign-in.ts";

const NAME_MAX_LENGTH = 80;
const MAX_ATTEMPTS = 3;

const PROVIDER_LABEL: Record<OAuthProvider, string> = {
  [OAuthProvider.google]: "Google",
  [OAuthProvider.apple]: "Apple",
};

const PROVIDER_METHOD: Record<OAuthProvider, AuthMethod> = {
  [OAuthProvider.google]: AuthMethod.google,
  [OAuthProvider.apple]: AuthMethod.apple,
};

export interface OAuthSignInInput {
  provider: OAuthProvider;
  profile: OAuthProfile;
  appleAuthorizationCode?: string | null;
  appleName?: string | null;
  device: SignInDevice;
  ctx: AuthRequestContext;
}

export interface OAuthSignInOutput {
  result: SignInResult;
  isNewUser: boolean;
}

export interface LinkedAccount {
  provider: OAuthProvider;
  email: string | null;
  createdAt: Date;
  lastUsedAt: Date | null;
}

const LINKED_ACCOUNT_SELECT = {
  provider: true,
  email: true,
  createdAt: true,
  lastUsedAt: true,
} as const;

function isUniqueViolation(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002"
  );
}

function roleNotAllowed() {
  return forbidden(
    "This account cannot use this app",
    "ROLE_NOT_ALLOWED_ON_CLIENT",
  );
}

function cleanName(name: string | null | undefined): string | null {
  const trimmed = name?.trim();
  return trimmed ? trimmed.slice(0, NAME_MAX_LENGTH).trim() : null;
}

/** Google is authoritative for an address only on gmail.com or its own Workspace domain. */
function googleOwnsEmail(email: string, hostedDomain: string | null): boolean {
  const domain = email.slice(email.lastIndexOf("@") + 1);
  return (
    domain === "gmail.com" ||
    (hostedDomain !== null && hostedDomain.toLowerCase() === domain)
  );
}

function displayName(user: { name: string | null; email: string }): string {
  return user.name ?? user.email;
}

function storeAppleRefreshToken(
  accountId: string,
  provider: OAuthProvider,
  code: string | null | undefined,
): void {
  if (provider !== OAuthProvider.apple || !code) return;
  void (async () => {
    const refreshToken = await exchangeAppleCode(code);
    if (!refreshToken) return;
    const encrypted = encryptSecret(Buffer.from(refreshToken, "utf8"));
    await prisma.oAuthAccount.updateMany({
      where: { id: accountId },
      data: {
        refreshTokenEncrypted: Uint8Array.from(encrypted.data),
        keyVersion: encrypted.keyVersion,
      },
    });
  })().catch((err: unknown) => {
    logger.error({ err }, "Apple refresh token could not be stored");
  });
}

async function onLinked(
  user: { id: string; email: string; name: string | null },
  provider: OAuthProvider,
  meta: RequestMeta,
  source: "sign-in" | "settings",
): Promise<void> {
  await recordAuthEvent({
    type: "oauth.linked",
    userId: user.id,
    method: PROVIDER_METHOD[provider],
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { provider, source },
  });
  queueSecurityEmail({
    template: "oauth-linked",
    to: user.email,
    data: { name: displayName(user), provider: PROVIDER_LABEL[provider] },
  });
}

async function signInLinked(
  input: OAuthSignInInput,
  account: {
    id: string;
    userId: string;
    email: string | null;
    emailVerified: boolean;
  },
): Promise<OAuthSignInOutput> {
  const { provider, profile, device, ctx } = input;
  const user = await prisma.user.findUnique({
    where: { id: account.userId },
    select: PUBLIC_USER_SELECT,
  });
  if (!user || !canUseApp(user, ctx)) throw roleNotAllowed();

  const providerEmail = profile.email ? normalizeEmail(profile.email) : null;
  const emailChanged =
    providerEmail !== null &&
    (providerEmail !== account.email ||
      profile.emailVerified !== account.emailVerified);

  await prisma.oAuthAccount.update({
    where: { id: account.id },
    data: {
      lastUsedAt: new Date(),
      ...(emailChanged
        ? { email: providerEmail, emailVerified: profile.emailVerified }
        : {}),
    },
  });

  const result = await completePrimarySignIn({
    user,
    method: PROVIDER_METHOD[provider],
    device,
    ctx,
  });
  return { result, isNewUser: false };
}

async function attemptSignIn(
  input: OAuthSignInInput,
): Promise<OAuthSignInOutput> {
  const { provider, profile, device, ctx } = input;

  const linked = await prisma.oAuthAccount.findUnique({
    where: {
      provider_providerUserId: { provider, providerUserId: profile.sub },
    },
    select: { id: true, userId: true, email: true, emailVerified: true },
  });
  if (linked) return signInLinked(input, linked);

  if (!profile.email) throw oauthEmailMissing();
  if (!profile.emailVerified) throw oauthEmailUnverified();
  const email = normalizeEmail(profile.email);
  const method = PROVIDER_METHOD[provider];

  const existing = await prisma.user.findUnique({
    where: { email },
    select: PUBLIC_USER_SELECT,
  });

  if (existing) {
    if (existing.role !== UserRole.buyer || ctx.client !== "mobile") {
      throw oauthLinkRequired();
    }
    if (
      provider === OAuthProvider.google &&
      !googleOwnsEmail(email, profile.hostedDomain)
    ) {
      throw oauthLinkRequired();
    }
    if (!canUseApp(existing, ctx)) throw roleNotAllowed();

    const account = await prisma.oAuthAccount.create({
      data: {
        userId: existing.id,
        provider,
        providerUserId: profile.sub,
        email,
        emailVerified: true,
        lastUsedAt: new Date(),
      },
      select: { id: true },
    });
    storeAppleRefreshToken(account.id, provider, input.appleAuthorizationCode);
    await onLinked(existing, provider, ctx, "sign-in");

    const result = await completePrimarySignIn({
      user: existing,
      method,
      device,
      ctx,
    });
    return { result, isNewUser: false };
  }

  if (ctx.client !== "mobile") throw accountNotFound();

  const name = cleanName(
    provider === OAuthProvider.apple ? input.appleName : profile.name,
  );
  const created = await prisma.$transaction(async (tx) => {
    const user: PublicUser = await tx.user.create({
      data: {
        email,
        name,
        role: UserRole.buyer,
        emailVerifiedAt: new Date(),
      },
      select: PUBLIC_USER_SELECT,
    });
    const account = await tx.oAuthAccount.create({
      data: {
        userId: user.id,
        provider,
        providerUserId: profile.sub,
        email,
        emailVerified: true,
        lastUsedAt: new Date(),
      },
      select: { id: true },
    });
    return { user, accountId: account.id };
  });

  storeAppleRefreshToken(
    created.accountId,
    provider,
    input.appleAuthorizationCode,
  );
  await recordAuthEvent({
    type: "account.created",
    userId: created.user.id,
    method,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    metadata: { source: provider },
  });
  await recordAuthEvent({
    type: "oauth.linked",
    userId: created.user.id,
    method,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    metadata: { provider, source: "sign-up" },
  });

  const result = await completePrimarySignIn({
    user: created.user,
    method,
    device,
    ctx,
  });
  return { result, isNewUser: true };
}

export function assertProviderAllowed(
  provider: OAuthProvider,
  client: AuthContext["client"],
): void {
  if (!OAUTH_ALLOWED_CLIENTS[provider].has(client)) {
    throw oauthProviderNotAllowed();
  }
}

export async function signInWithOAuth(
  input: OAuthSignInInput,
): Promise<OAuthSignInOutput> {
  assertProviderAllowed(input.provider, input.ctx.client);
  for (let attempt = 1; ; attempt++) {
    try {
      return await attemptSignIn(input);
    } catch (err) {
      if (!isUniqueViolation(err) || attempt >= MAX_ATTEMPTS) throw err;
    }
  }
}

export async function listLinkedAccounts(
  userId: string,
): Promise<LinkedAccount[]> {
  return prisma.oAuthAccount.findMany({
    where: { userId },
    select: LINKED_ACCOUNT_SELECT,
    orderBy: { createdAt: "asc" },
  });
}

async function linkConflict(
  userId: string,
  provider: OAuthProvider,
  sub: string,
): Promise<Error | null> {
  const bySub = await prisma.oAuthAccount.findUnique({
    where: { provider_providerUserId: { provider, providerUserId: sub } },
    select: { userId: true },
  });
  if (bySub) {
    return bySub.userId === userId
      ? oauthProviderAlreadyLinked()
      : oauthAccountInUse();
  }
  const byUser = await prisma.oAuthAccount.findUnique({
    where: { userId_provider: { userId, provider } },
    select: { id: true },
  });
  return byUser ? oauthProviderAlreadyLinked() : null;
}

export async function linkProvider(
  auth: AuthContext,
  provider: OAuthProvider,
  profile: OAuthProfile,
  meta: RequestMeta,
  appleAuthorizationCode?: string | null,
): Promise<LinkedAccount> {
  assertProviderAllowed(provider, auth.client);
  await assertRecentAuth(auth);

  const conflict = await linkConflict(auth.userId, provider, profile.sub);
  if (conflict) throw conflict;

  const user = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: { id: true, email: true, name: true },
  });
  if (!user) throw roleNotAllowed();

  let account: LinkedAccount & { id: string };
  try {
    account = await prisma.oAuthAccount.create({
      data: {
        userId: auth.userId,
        provider,
        providerUserId: profile.sub,
        email: profile.email ? normalizeEmail(profile.email) : null,
        emailVerified: profile.emailVerified,
      },
      select: { id: true, ...LINKED_ACCOUNT_SELECT },
    });
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    throw (
      (await linkConflict(auth.userId, provider, profile.sub)) ??
      oauthProviderAlreadyLinked()
    );
  }

  storeAppleRefreshToken(account.id, provider, appleAuthorizationCode);
  await onLinked(user, provider, meta, "settings");

  const { id: _id, ...linked } = account;
  return linked;
}

export async function unlinkProvider(
  auth: AuthContext,
  provider: OAuthProvider,
  meta: RequestMeta,
): Promise<void> {
  const account = await prisma.oAuthAccount.findUnique({
    where: { userId_provider: { userId: auth.userId, provider } },
    select: { id: true, refreshTokenEncrypted: true, keyVersion: true },
  });
  if (!account) throw oauthProviderNotLinked();

  if (account.refreshTokenEncrypted) {
    try {
      const refreshToken = decryptSecret(
        account.refreshTokenEncrypted,
        account.keyVersion,
      ).toString("utf8");
      await revokeAppleToken(refreshToken);
    } catch (err) {
      logger.error({ err }, "Apple refresh token could not be revoked");
    }
  }

  const { count } = await prisma.oAuthAccount.deleteMany({
    where: { id: account.id },
  });
  if (count === 0) throw oauthProviderNotLinked();

  await recordAuthEvent({
    type: "oauth.unlinked",
    userId: auth.userId,
    method: PROVIDER_METHOD[provider],
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { provider },
  });

  const user = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: { email: true, name: true },
  });
  if (user) {
    queueSecurityEmail({
      template: "oauth-unlinked",
      to: user.email,
      data: { name: displayName(user), provider: PROVIDER_LABEL[provider] },
    });
  }
}
