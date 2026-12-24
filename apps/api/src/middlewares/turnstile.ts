import { randomUUID } from "node:crypto";
import type { Request, RequestHandler } from "express";
import { env } from "../config/env.ts";
import { AppError } from "../errors/app-error.ts";
import { webClientForOrigin } from "../features/auth/utils/cookies.ts";
import { logger } from "../lib/logger.ts";

const SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TOKEN_HEADER = "cf-turnstile-response";
const TOKEN_MAX_LENGTH = 2048;
const TIMEOUT_MS = 5000;

interface SiteverifyResponse {
  success?: boolean;
  hostname?: string;
  "error-codes"?: string[];
}

const turnstileRequired = () =>
  new AppError(400, "TURNSTILE_REQUIRED", "Anti-bot verification is required");
const turnstileFailed = () =>
  new AppError(403, "TURNSTILE_FAILED", "Anti-bot verification failed");
const turnstileUnavailable = () =>
  new AppError(
    503,
    "TURNSTILE_UNAVAILABLE",
    "Anti-bot verification is unavailable, please try again",
  );

function hostnameOf(origin: string): string | null {
  try {
    return new URL(origin).hostname;
  } catch {
    return null;
  }
}

const allowedHostnames = new Set(
  [...env.WEB_SELLER_ORIGINS, ...env.WEB_ADMIN_ORIGINS]
    .map(hostnameOf)
    .filter((hostname): hostname is string => hostname !== null),
);

async function verifyToken(req: Request, token: string): Promise<void> {
  let response: globalThis.Response;
  try {
    response = await fetch(SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret: env.TURNSTILE_SECRET_KEY,
        response: token,
        ...(req.ip ? { remoteip: req.ip } : {}),
        idempotency_key: randomUUID(),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    logger.warn({ err }, "Turnstile siteverify unreachable");
    throw turnstileUnavailable();
  }

  if (response.status !== 200) {
    logger.warn({ status: response.status }, "Turnstile siteverify error");
    throw turnstileUnavailable();
  }

  let result: SiteverifyResponse;
  try {
    result = (await response.json()) as SiteverifyResponse;
  } catch (err) {
    logger.warn({ err }, "Turnstile siteverify returned invalid JSON");
    throw turnstileUnavailable();
  }

  const hostnameOk =
    typeof result.hostname === "string" &&
    allowedHostnames.has(result.hostname);
  if (result.success !== true || !hostnameOk) {
    logger.warn(
      { errorCodes: result["error-codes"] ?? [], hostname: result.hostname },
      "Turnstile verification refused",
    );
    throw turnstileFailed();
  }
}

// Web clients only (seller, admin): the mobile app sends no token.
export function requireTurnstile(): RequestHandler {
  return (req, _res, next) => {
    if (!env.TURNSTILE_SECRET_KEY || !webClientForOrigin(req.get("origin"))) {
      next();
      return;
    }
    const token = req.get(TOKEN_HEADER);
    if (!token || token.length > TOKEN_MAX_LENGTH) {
      next(turnstileRequired());
      return;
    }
    verifyToken(req, token).then(() => next(), next);
  };
}
