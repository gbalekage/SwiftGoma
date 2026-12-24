import type { Request, RequestHandler, Response } from "express";
import { forbidden, unauthorized } from "../../../errors/app-error.ts";
import { logger } from "../../../lib/logger.ts";
import { signedInUserLimit } from "../../../middlewares/auth-rate-limit.ts";
import { CLIENT_ALLOWED_ROLES } from "../config/auth-policy.ts";
import type { AuthClient, AuthContext } from "../types.ts";
import { accountPendingDeletion } from "../utils/account-errors.ts";
import { clearSessionCookie, extractSessionToken } from "../utils/cookies.ts";
import {
  isTwoFactorSatisfied,
  resolveSession,
  touchSession,
} from "../utils/session.ts";

export interface RequireAuthOptions {
  allowPendingTwoFactor?: boolean;
  allowPendingDeletion?: boolean;
}

async function authenticate(
  req: Request,
  res: Response,
  options: RequireAuthOptions,
): Promise<void> {
  const extracted = extractSessionToken(req);
  if (!extracted) throw unauthorized();

  const session = await resolveSession(extracted.token, extracted.kind);
  if (!session) {
    if (extracted.client) clearSessionCookie(res, extracted.client);
    throw unauthorized("Session expired or revoked", "SESSION_INVALID");
  }

  const client: AuthClient = extracted.client ?? "mobile";
  if (!CLIENT_ALLOWED_ROLES[client].has(session.role)) {
    throw forbidden(
      "This account cannot use this app",
      "ROLE_NOT_ALLOWED_ON_CLIENT",
    );
  }

  const twoFactorSatisfied = isTwoFactorSatisfied(session);
  if (!twoFactorSatisfied && !options.allowPendingTwoFactor) {
    throw forbidden(
      "Two-factor authentication must be set up first",
      "TWO_FACTOR_SETUP_REQUIRED",
    );
  }

  if (session.deletionScheduledAt !== null && !options.allowPendingDeletion) {
    throw accountPendingDeletion();
  }

  const auth: AuthContext = {
    userId: session.userId,
    role: session.role,
    sessionId: session.sessionId,
    deviceId: session.deviceId,
    kind: session.kind,
    client,
    twoFactorSatisfied,
    sessionCreatedAt: session.createdAt,
    deletionScheduledAt: session.deletionScheduledAt,
  };
  res.locals.auth = auth;

  touchSession(session).catch((err: unknown) =>
    logger.warn({ err }, "Session touch failed"),
  );
}

export function requireAuth(options: RequireAuthOptions = {}): RequestHandler {
  return (req, res, next) => {
    authenticate(req, res, options).then(
      () => signedInUserLimit(req, res, next),
      next,
    );
  };
}

export function getAuth(res: Response): AuthContext {
  const auth = res.locals.auth as AuthContext | undefined;
  if (!auth) throw unauthorized();
  return auth;
}
