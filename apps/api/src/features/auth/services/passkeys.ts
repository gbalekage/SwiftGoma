import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { isoBase64URL, isoUint8Array } from "@simplewebauthn/server/helpers";
import { env } from "../../../config/env.ts";
import {
  AppError,
  forbidden,
  unauthorized,
} from "../../../errors/app-error.ts";
import { Prisma } from "../../../generated/prisma/client.ts";
import {
  AuthMethod,
  PasskeyDeviceType,
  SensitiveActionMethod,
  type SensitiveAction,
} from "../../../generated/prisma/enums.ts";
import { logger } from "../../../lib/logger.ts";
import { prisma } from "../../../lib/prisma.ts";
import { PUBLIC_USER_SELECT } from "../../users/types.ts";
import { PASSKEY_POLICY } from "../config/auth-policy.ts";
import type { AuthContext, PasskeyTransport } from "../types.ts";
import { canUseApp } from "../utils/access.ts";
import { recordAuthEvent } from "../utils/auth-events.ts";
import { safeEqualString } from "../utils/crypto.ts";
import {
  passkeyAlreadyRegistered,
  passkeyChallengeInvalid,
  passkeyCounterError,
  passkeyLimitReached,
  passkeyNotConfigured,
  passkeyNotFound,
  passkeyVerificationFailed,
  sensitiveActionAlreadyConfirmed,
} from "../utils/passkey-errors.ts";
import { assertRecentAuth, markReauthenticated } from "../utils/recent-auth.ts";
import type {
  AuthRequestContext,
  RequestMeta,
} from "../utils/request-context.ts";
import {
  getEmailRecipient,
  queueSecurityEmail,
} from "../utils/security-email.ts";
import {
  consumeChallenge,
  saveChallenge,
} from "../utils/webauthn-challenge.ts";
import {
  completePrimarySignIn,
  type SignInDevice,
  type SignInResult,
} from "./sign-in.ts";

// ─── Types ───

type RegistrationOptions = Awaited<
  ReturnType<typeof generateRegistrationOptions>
>;
type AuthenticationOptions = Awaited<
  ReturnType<typeof generateAuthenticationOptions>
>;

export interface CeremonyStart<T> {
  challengeId: string;
  options: T;
}

export interface PasskeySummary {
  id: string;
  name: string | null;
  deviceType: PasskeyDeviceType;
  backedUp: boolean;
  createdAt: Date;
}

export interface PasskeyListItem extends PasskeySummary {
  lastUsedAt: Date | null;
}

export type ReauthInput =
  | { purpose: "reauth" }
  | { purpose: "confirm"; action: SensitiveAction; referenceId: string };

export type ReauthResult =
  | { purpose: "reauth"; reauthenticatedUntil: Date }
  | { purpose: "confirm"; confirmationId: string };

interface StoredPasskey {
  id: string;
  userId: string;
  name: string | null;
  publicKey: Uint8Array;
  signCount: bigint;
  transports: string[];
}

type AssertionFlow = "sign-in" | "reauth" | "confirm";

// ─── Constants ───

const NULL_AAGUID = "00000000-0000-0000-0000-000000000000";
const DATE_TIME_ZONE = "Africa/Lubumbashi";
const SIGN_IN_FAILURE_STATUS = 401;
const REAUTH_FAILURE_STATUS = 400;

const KNOWN_TRANSPORTS: ReadonlySet<string> = new Set<PasskeyTransport>([
  "ble",
  "hybrid",
  "internal",
  "nfc",
  "smart-card",
  "usb",
]);

const PASSKEY_SUMMARY_SELECT = {
  id: true,
  name: true,
  deviceType: true,
  backedUp: true,
  createdAt: true,
} as const;

const PASSKEY_LIST_SELECT = {
  ...PASSKEY_SUMMARY_SELECT,
  lastUsedAt: true,
} as const;

const STORED_PASSKEY_SELECT = {
  id: true,
  userId: true,
  name: true,
  publicKey: true,
  signCount: true,
  transports: true,
} as const;

// ─── Helpers ───

const sessionInvalid = () =>
  unauthorized("Session expired or revoked", "SESSION_INVALID");

function isUniqueViolation(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002"
  );
}

function displayName(user: { name: string | null; email: string }): string {
  return user.name ?? user.email;
}

function errorReason(err: unknown): string {
  return err instanceof Error ? err.message : "unknown";
}

function toTransports(
  values: readonly string[] | undefined,
): PasskeyTransport[] {
  return (values ?? []).filter((value): value is PasskeyTransport =>
    KNOWN_TRANSPORTS.has(value),
  );
}

function webauthnUserId(userId: string) {
  return isoUint8Array.fromUTF8String(userId);
}

function webauthnUserHandle(userId: string): string {
  return isoBase64URL.fromUTF8String(userId);
}

function credentialIdToBase64URL(bytes: Uint8Array): string {
  return isoBase64URL.fromBuffer(new Uint8Array(bytes));
}

function decodeCredentialId(id: string): Uint8Array<ArrayBuffer> | null {
  if (!isoBase64URL.isBase64URL(id)) return null;
  return Uint8Array.from(isoBase64URL.toBuffer(id));
}

function defaultPasskeyName(now = new Date()): string {
  const date = new Intl.DateTimeFormat("fr-FR", {
    timeZone: DATE_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(now);
  return `Passkey ${date}`;
}

export function assertConfigured(): void {
  if (!env.WEBAUTHN_RP_ID || env.WEBAUTHN_ORIGINS.length === 0) {
    throw passkeyNotConfigured();
  }
}

async function alertCounterError(
  passkey: StoredPasskey,
  receivedCounter: number,
  flow: AssertionFlow,
  meta: RequestMeta,
): Promise<void> {
  await recordAuthEvent({
    type: "passkey.counter_error",
    userId: passkey.userId,
    method: AuthMethod.passkey,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: {
      passkeyId: passkey.id,
      flow,
      storedCounter: passkey.signCount.toString(),
      receivedCounter,
    },
  });
  const recipient = await getEmailRecipient(passkey.userId);
  if (recipient) {
    queueSecurityEmail({
      template: "passkey-counter-alert",
      to: recipient.to,
      data: { name: recipient.name, passkeyName: passkey.name ?? "Passkey" },
    });
  }
}

/**
 * Steps 3 to 6 shared by sign-in and reauth: userHandle, signature,
 * counter, then an atomic counter update (guards against parallel replays).
 *
 * The library gets counter 0 so it never throws on its own counter check:
 * that check runs before the signature and would hide PASSKEY_COUNTER_ERROR.
 * Our check runs after a valid signature.
 */
async function verifyAssertion(params: {
  passkey: StoredPasskey;
  response: AuthenticationResponseJSON;
  expectedChallenge: string;
  failureStatus: 400 | 401;
  flow: AssertionFlow;
  meta: RequestMeta;
}): Promise<void> {
  const { passkey, response, flow, meta } = params;
  const fail = () => passkeyVerificationFailed(params.failureStatus);

  const userHandle: unknown = response.response.userHandle;
  if (userHandle !== undefined && userHandle !== null && userHandle !== "") {
    if (
      typeof userHandle !== "string" ||
      !safeEqualString(userHandle, webauthnUserHandle(passkey.userId))
    ) {
      throw fail();
    }
  }

  let verification: Awaited<ReturnType<typeof verifyAuthenticationResponse>>;
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: params.expectedChallenge,
      expectedOrigin: env.WEBAUTHN_ORIGINS,
      expectedRPID: env.WEBAUTHN_RP_ID,
      credential: {
        id: response.id,
        publicKey: new Uint8Array(passkey.publicKey),
        counter: 0,
        transports: toTransports(passkey.transports),
      },
      requireUserVerification: true,
    });
  } catch (err) {
    logger.warn(
      { reason: errorReason(err), passkeyId: passkey.id, flow },
      "Passkey assertion verification failed",
    );
    throw fail();
  }
  if (!verification.verified) throw fail();

  const { newCounter, credentialBackedUp } = verification.authenticationInfo;
  const received = BigInt(newCounter);
  if (
    (passkey.signCount > 0n || received > 0n) &&
    received <= passkey.signCount
  ) {
    await alertCounterError(passkey, newCounter, flow, meta);
    throw passkeyCounterError();
  }

  const { count } = await prisma.passkey.updateMany({
    where: { id: passkey.id, signCount: passkey.signCount },
    data: {
      signCount: received,
      lastUsedAt: new Date(),
      backedUp: credentialBackedUp,
    },
  });
  if (count === 0) throw fail();
}

// ─── Registration ───

export async function startRegistration(
  auth: AuthContext,
): Promise<CeremonyStart<RegistrationOptions>> {
  assertConfigured();
  await assertRecentAuth(auth);

  const user = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: {
      id: true,
      email: true,
      name: true,
      passkeys: { select: { credentialId: true, transports: true } },
    },
  });
  if (!user) throw sessionInvalid();
  if (user.passkeys.length >= PASSKEY_POLICY.maxPerUser) {
    throw passkeyLimitReached(PASSKEY_POLICY.maxPerUser);
  }

  const options = await generateRegistrationOptions({
    rpName: PASSKEY_POLICY.rpName,
    rpID: env.WEBAUTHN_RP_ID,
    userID: webauthnUserId(user.id),
    userName: user.email,
    userDisplayName: displayName(user),
    attestationType: "none",
    excludeCredentials: user.passkeys.map((passkey) => ({
      id: credentialIdToBase64URL(passkey.credentialId),
      transports: toTransports(passkey.transports),
    })),
    authenticatorSelection: {
      residentKey: "required",
      userVerification: "required",
    },
    supportedAlgorithmIDs: [-7, -257],
  });

  const challengeId = await saveChallenge("registration", {
    challenge: options.challenge,
    userId: user.id,
    sessionId: auth.sessionId,
    purpose: null,
    action: null,
    referenceId: null,
  });

  return { challengeId, options };
}

export async function finishRegistration(
  auth: AuthContext,
  challengeId: string,
  response: RegistrationResponseJSON,
  meta: RequestMeta,
  name?: string | null,
): Promise<PasskeySummary> {
  assertConfigured();
  await assertRecentAuth(auth);

  const record = await consumeChallenge("registration", challengeId);
  if (!record || record.userId !== auth.userId) {
    throw passkeyChallengeInvalid();
  }

  let verification: Awaited<ReturnType<typeof verifyRegistrationResponse>>;
  try {
    verification = await verifyRegistrationResponse({
      response,
      expectedChallenge: record.challenge,
      expectedOrigin: env.WEBAUTHN_ORIGINS,
      expectedRPID: env.WEBAUTHN_RP_ID,
      requireUserVerification: true,
    });
  } catch (err) {
    logger.warn(
      { reason: errorReason(err), userId: auth.userId },
      "Passkey registration verification failed",
    );
    throw passkeyVerificationFailed(400);
  }
  if (!verification.verified) {
    logger.warn({ userId: auth.userId }, "Passkey registration not verified");
    throw passkeyVerificationFailed(400);
  }

  const user = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: { email: true, name: true, _count: { select: { passkeys: true } } },
  });
  if (!user) throw sessionInvalid();
  if (user._count.passkeys >= PASSKEY_POLICY.maxPerUser) {
    throw passkeyLimitReached(PASSKEY_POLICY.maxPerUser);
  }

  const info = verification.registrationInfo;
  const { credential } = info;
  const passkeyName = name ?? defaultPasskeyName();

  let passkey: PasskeySummary;
  try {
    passkey = await prisma.passkey.create({
      data: {
        userId: auth.userId,
        credentialId: Uint8Array.from(isoBase64URL.toBuffer(credential.id)),
        publicKey: Uint8Array.from(credential.publicKey),
        signCount: BigInt(credential.counter),
        transports: toTransports(credential.transports),
        deviceType:
          info.credentialDeviceType === "multiDevice"
            ? PasskeyDeviceType.multi_device
            : PasskeyDeviceType.single_device,
        backedUp: info.credentialBackedUp,
        aaguid: info.aaguid === NULL_AAGUID ? null : info.aaguid,
        name: passkeyName,
      },
      select: PASSKEY_SUMMARY_SELECT,
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw passkeyAlreadyRegistered();
    throw err;
  }

  await recordAuthEvent({
    type: "passkey.registered",
    userId: auth.userId,
    method: AuthMethod.passkey,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: {
      passkeyId: passkey.id,
      deviceType: passkey.deviceType,
      backedUp: passkey.backedUp,
      client: auth.client,
    },
  });
  queueSecurityEmail({
    template: "passkey-added",
    to: user.email,
    data: { name: displayName(user), passkeyName },
  });

  return passkey;
}

// ─── Sign-in ───

export async function startSignIn(): Promise<
  CeremonyStart<AuthenticationOptions>
> {
  assertConfigured();
  const options = await generateAuthenticationOptions({
    rpID: env.WEBAUTHN_RP_ID,
    allowCredentials: [],
    userVerification: "required",
  });
  const challengeId = await saveChallenge("authentication", {
    challenge: options.challenge,
    userId: null,
    sessionId: null,
    purpose: null,
    action: null,
    referenceId: null,
  });
  return { challengeId, options };
}

export async function finishSignIn(
  challengeId: string,
  response: AuthenticationResponseJSON,
  device: SignInDevice,
  ctx: AuthRequestContext,
): Promise<SignInResult> {
  assertConfigured();

  const record = await consumeChallenge("authentication", challengeId);
  if (!record) throw passkeyChallengeInvalid();

  const credentialId = decodeCredentialId(response.id);
  const passkey = credentialId
    ? await prisma.passkey.findUnique({
        where: { credentialId },
        select: STORED_PASSKEY_SELECT,
      })
    : null;

  try {
    if (!passkey) throw passkeyVerificationFailed(SIGN_IN_FAILURE_STATUS);
    await verifyAssertion({
      passkey,
      response,
      expectedChallenge: record.challenge,
      failureStatus: SIGN_IN_FAILURE_STATUS,
      flow: "sign-in",
      meta: ctx,
    });
  } catch (err) {
    if (err instanceof AppError && err.code === "PASSKEY_VERIFICATION_FAILED") {
      await recordAuthEvent({
        type: "login.failed",
        userId: passkey?.userId ?? null,
        method: AuthMethod.passkey,
        ip: ctx.ip,
        userAgent: ctx.userAgent,
        metadata: {
          flow: "passkey",
          client: ctx.client,
          reason: passkey ? "verification_failed" : "unknown_passkey",
        },
      });
    }
    throw err;
  }

  const user = await prisma.user.findUnique({
    where: { id: passkey.userId },
    select: PUBLIC_USER_SELECT,
  });
  if (!user || !canUseApp(user, ctx)) {
    throw forbidden(
      "This account cannot use this app",
      "ROLE_NOT_ALLOWED_ON_CLIENT",
    );
  }

  return completePrimarySignIn({
    user,
    method: AuthMethod.passkey,
    device,
    ctx,
    secondFactorSatisfied: true,
  });
}

// ─── Reauthentication and sensitive action confirmation ───

export async function startReauth(
  auth: AuthContext,
  input: ReauthInput,
): Promise<CeremonyStart<AuthenticationOptions>> {
  assertConfigured();

  const passkeys = await prisma.passkey.findMany({
    where: { userId: auth.userId },
    select: { credentialId: true, transports: true },
  });
  if (passkeys.length === 0) throw passkeyNotFound();

  if (input.purpose === "confirm") {
    const existing = await prisma.sensitiveActionConfirmation.findUnique({
      where: {
        action_referenceId: {
          action: input.action,
          referenceId: input.referenceId,
        },
      },
      select: { id: true },
    });
    if (existing) throw sensitiveActionAlreadyConfirmed();
  }

  const options = await generateAuthenticationOptions({
    rpID: env.WEBAUTHN_RP_ID,
    allowCredentials: passkeys.map((passkey) => ({
      id: credentialIdToBase64URL(passkey.credentialId),
      transports: toTransports(passkey.transports),
    })),
    userVerification: "required",
  });

  const challengeId = await saveChallenge(
    "reauth",
    {
      challenge: options.challenge,
      userId: auth.userId,
      sessionId: auth.sessionId,
      purpose: input.purpose,
      action: input.purpose === "confirm" ? input.action : null,
      referenceId: input.purpose === "confirm" ? input.referenceId : null,
    },
    PASSKEY_POLICY.reauthChallengeTtlSeconds,
  );

  return { challengeId, options };
}

export async function finishReauth(
  auth: AuthContext,
  challengeId: string,
  response: AuthenticationResponseJSON,
  meta: RequestMeta,
): Promise<ReauthResult> {
  assertConfigured();

  const record = await consumeChallenge("reauth", challengeId);
  if (
    !record ||
    !record.purpose ||
    record.userId !== auth.userId ||
    record.sessionId !== auth.sessionId
  ) {
    throw passkeyChallengeInvalid();
  }

  const credentialId = decodeCredentialId(response.id);
  const passkey = credentialId
    ? await prisma.passkey.findFirst({
        where: { credentialId, userId: auth.userId },
        select: STORED_PASSKEY_SELECT,
      })
    : null;

  const eventBase = {
    userId: auth.userId,
    method: AuthMethod.passkey,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  };

  try {
    if (!passkey) throw passkeyVerificationFailed(REAUTH_FAILURE_STATUS);
    await verifyAssertion({
      passkey,
      response,
      expectedChallenge: record.challenge,
      failureStatus: REAUTH_FAILURE_STATUS,
      flow: record.purpose,
      meta,
    });
  } catch (err) {
    if (record.purpose === "confirm" && err instanceof AppError) {
      await recordAuthEvent({
        ...eventBase,
        type: "sensitive_action.failed",
        metadata: {
          action: record.action,
          referenceId: record.referenceId,
          reason: err.code,
        },
      });
    }
    throw err;
  }

  if (record.purpose === "reauth") {
    const reauthenticatedUntil = await markReauthenticated(
      auth.sessionId,
      "passkey",
    );
    await recordAuthEvent({
      ...eventBase,
      type: "reauth.succeeded",
      metadata: { passkeyId: passkey.id, client: auth.client },
    });
    return { purpose: "reauth", reauthenticatedUntil };
  }

  if (!record.action || !record.referenceId) throw passkeyChallengeInvalid();

  let confirmationId: string;
  try {
    const confirmation = await prisma.sensitiveActionConfirmation.create({
      data: {
        userId: auth.userId,
        action: record.action,
        referenceId: record.referenceId,
        sessionId: auth.sessionId,
        ip: meta.ip,
        method: SensitiveActionMethod.passkey,
      },
      select: { id: true },
    });
    confirmationId = confirmation.id;
  } catch (err) {
    if (isUniqueViolation(err)) throw sensitiveActionAlreadyConfirmed();
    throw err;
  }

  await recordAuthEvent({
    ...eventBase,
    type: "sensitive_action.confirmed",
    metadata: {
      action: record.action,
      referenceId: record.referenceId,
      confirmationId,
      passkeyId: passkey.id,
    },
  });

  return { purpose: "confirm", confirmationId };
}

/** Single use: true once for a recent confirmation, then false. Not routed yet. */
export async function consumeSensitiveActionConfirmation(
  userId: string,
  action: SensitiveAction,
  referenceId: string,
  maxAgeSeconds = 300,
): Promise<boolean> {
  const { count } = await prisma.sensitiveActionConfirmation.updateMany({
    where: {
      userId,
      action,
      referenceId,
      usedAt: null,
      confirmedAt: { gte: new Date(Date.now() - maxAgeSeconds * 1000) },
    },
    data: { usedAt: new Date() },
  });
  return count > 0;
}

// ─── Management ───

export async function listPasskeys(userId: string): Promise<PasskeyListItem[]> {
  return prisma.passkey.findMany({
    where: { userId },
    select: PASSKEY_LIST_SELECT,
    orderBy: { createdAt: "asc" },
  });
}

export async function renamePasskey(
  auth: AuthContext,
  id: string,
  name: string,
  meta: RequestMeta,
): Promise<PasskeyListItem> {
  const { count } = await prisma.passkey.updateMany({
    where: { id, userId: auth.userId },
    data: { name },
  });
  if (count === 0) throw passkeyNotFound();

  const passkey = await prisma.passkey.findFirst({
    where: { id, userId: auth.userId },
    select: PASSKEY_LIST_SELECT,
  });
  if (!passkey) throw passkeyNotFound();

  await recordAuthEvent({
    type: "passkey.renamed",
    userId: auth.userId,
    method: AuthMethod.passkey,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { passkeyId: id },
  });
  return passkey;
}

export async function deletePasskey(
  auth: AuthContext,
  id: string,
  meta: RequestMeta,
): Promise<void> {
  await assertRecentAuth(auth);

  const passkey = await prisma.passkey.findFirst({
    where: { id, userId: auth.userId },
    select: { name: true },
  });
  if (!passkey) throw passkeyNotFound();

  const { count } = await prisma.passkey.deleteMany({
    where: { id, userId: auth.userId },
  });
  if (count === 0) throw passkeyNotFound();

  await recordAuthEvent({
    type: "passkey.removed",
    userId: auth.userId,
    method: AuthMethod.passkey,
    deviceId: auth.deviceId,
    ip: meta.ip,
    userAgent: meta.userAgent,
    metadata: { passkeyId: id },
  });

  const recipient = await getEmailRecipient(auth.userId);
  if (recipient) {
    queueSecurityEmail({
      template: "passkey-removed",
      to: recipient.to,
      data: { name: recipient.name, passkeyName: passkey.name ?? "Passkey" },
    });
  }
}
