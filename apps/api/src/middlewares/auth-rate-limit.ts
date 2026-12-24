import type { Request, Response } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { AppError } from "../errors/app-error.ts";
import { AUTH_RATE_LIMITERS } from "../features/auth/config/redis-keys.ts";
import type { AuthContext } from "../features/auth/types.ts";
import { hmacHex } from "../features/auth/utils/crypto.ts";
import { normalizeEmail } from "../features/auth/utils/identifiers.ts";
import { createRateLimitStore } from "../lib/rate-limit-store.ts";

const MINUTE_MS = 60_000;

function ipKey(req: Request): string {
  return `ip:${ipKeyGenerator(req.ip ?? "unknown")}`;
}

function emailKey(req: Request): string {
  const email: unknown = req.body?.email;
  if (typeof email === "string" && email.trim() !== "") {
    return `email:${hmacHex(normalizeEmail(email), "rate-limit:email")}`;
  }
  return ipKey(req);
}

function pendingTokenKey(req: Request): string {
  const pendingToken: unknown = req.body?.pendingToken;
  if (typeof pendingToken === "string" && pendingToken.trim() !== "") {
    return `pending:${hmacHex(pendingToken.trim(), "rate-limit:pending")}`;
  }
  return ipKey(req);
}

export function userKey(req: Request, res: Response): string {
  const auth = res.locals.auth as AuthContext | undefined;
  return auth ? `user:${auth.userId}` : ipKey(req);
}

function authLimiter(
  name: string,
  windowMs: number,
  limit: number,
  keyGenerator: (req: Request, res: Response) => string,
  passOnStoreError = false,
) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    store: createRateLimitStore(name),
    passOnStoreError,
    keyGenerator,
    handler: (_req, _res, next) => {
      next(
        new AppError(
          429,
          "RATE_LIMITED",
          "Too many attempts, please try again later",
        ),
      );
    },
  });
}

export const otpSendIpLimit = authLimiter(
  AUTH_RATE_LIMITERS.otpSendIp,
  15 * MINUTE_MS,
  30,
  ipKey,
);
export const otpSendEmailLimit = authLimiter(
  AUTH_RATE_LIMITERS.otpSendSubject,
  60 * MINUTE_MS,
  6,
  emailKey,
);
export const loginIpLimit = authLimiter(
  AUTH_RATE_LIMITERS.loginIp,
  15 * MINUTE_MS,
  60,
  ipKey,
);
export const loginEmailLimit = authLimiter(
  AUTH_RATE_LIMITERS.loginSubject,
  60 * MINUTE_MS,
  20,
  emailKey,
);
export const twoFactorUserLimit = authLimiter(
  AUTH_RATE_LIMITERS.twoFactorUser,
  15 * MINUTE_MS,
  5,
  userKey,
);
export const adminUserLimit = authLimiter(
  AUTH_RATE_LIMITERS.adminUser,
  15 * MINUTE_MS,
  300,
  userKey,
);

export const signedInUserLimit = authLimiter(
  AUTH_RATE_LIMITERS.apiUser,
  15 * MINUTE_MS,
  300,
  userKey,
  true,
);

export const deviceApprovalPollLimit = authLimiter(
  AUTH_RATE_LIMITERS.deviceApprovalPoll,
  5 * MINUTE_MS,
  30,
  pendingTokenKey,
);

export const profileWriteLimit = authLimiter(
  AUTH_RATE_LIMITERS.profileWrite,
  15 * MINUTE_MS,
  60,
  userKey,
  true,
);

export const avatarUploadLimit = authLimiter(
  AUTH_RATE_LIMITERS.avatarUpload,
  60 * MINUTE_MS,
  10,
  userKey,
  true,
);
