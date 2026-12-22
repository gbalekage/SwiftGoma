import type { CookieOptions, Request, Response } from "express";
import { env, isProduction } from "../../../config/env.ts";
import { SessionKind } from "../types.ts";
import type { AuthClient } from "../types.ts";

export type WebClient = Exclude<AuthClient, "mobile">;

const DEVICE_COOKIE_MAX_AGE_MS = 400 * 24 * 60 * 60 * 1000;

export function webClientForOrigin(
  origin: string | null | undefined,
): WebClient | null {
  if (!origin) return null;
  if (env.WEB_SELLER_ORIGINS.includes(origin)) return "seller";
  if (env.WEB_ADMIN_ORIGINS.includes(origin)) return "admin";
  return null;
}

export function resolveWebClient(req: Request): WebClient | null {
  return webClientForOrigin(req.get("origin"));
}

function cookieName(base: string): string {
  return isProduction ? `__Host-${base}` : base;
}

export function sessionCookieName(client: WebClient): string {
  return cookieName(`sg_${client}_session`);
}

export function deviceCookieName(client: WebClient): string {
  return cookieName(`sg_${client}_device`);
}

function baseCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax",
    path: "/",
  };
}

export function setSessionCookie(
  res: Response,
  client: WebClient,
  token: string,
  expiresAt: Date,
): void {
  res.cookie(sessionCookieName(client), token, {
    ...baseCookieOptions(),
    expires: expiresAt,
  });
}

export function clearSessionCookie(res: Response, client: WebClient): void {
  res.clearCookie(sessionCookieName(client), baseCookieOptions());
}

export function setDeviceCookie(
  res: Response,
  client: WebClient,
  deviceKey: string,
): void {
  res.cookie(deviceCookieName(client), deviceKey, {
    ...baseCookieOptions(),
    maxAge: DEVICE_COOKIE_MAX_AGE_MS,
  });
}

export function readDeviceCookie(
  req: Request,
  client: WebClient,
): string | null {
  return readCookie(req, deviceCookieName(client));
}

export function parseCookieHeader(
  header: string | null | undefined,
  name: string,
): string | null {
  if (!header) return null;

  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() !== name) continue;
    const raw = part.slice(index + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return null;
    }
  }
  return null;
}

export function readCookie(req: Request, name: string): string | null {
  return parseCookieHeader(req.headers.cookie, name);
}

export function parseBearerHeader(
  header: string | null | undefined,
): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match?.[1] ?? null;
}

export function readBearerToken(req: Request): string | null {
  return parseBearerHeader(req.get("authorization"));
}

export type ExtractedSessionToken =
  | { token: string; kind: typeof SessionKind.mobile_bearer; client: null }
  | { token: string; kind: typeof SessionKind.web_cookie; client: WebClient };

export interface SessionTokenHeaders {
  origin?: string | null;
  cookie?: string | null;
  authorization?: string | null;
}

/** Works without an Express request (Socket.IO handshake). */
export function extractSessionTokenFromHeaders(
  headers: SessionTokenHeaders,
  token: string | null = null,
): ExtractedSessionToken | null {
  const bearer = token || parseBearerHeader(headers.authorization);
  if (bearer) {
    return { token: bearer, kind: SessionKind.mobile_bearer, client: null };
  }

  const client = webClientForOrigin(headers.origin);
  if (!client) return null;
  const cookie = parseCookieHeader(headers.cookie, sessionCookieName(client));
  return cookie
    ? { token: cookie, kind: SessionKind.web_cookie, client }
    : null;
}

export function extractSessionToken(
  req: Request,
): ExtractedSessionToken | null {
  return extractSessionTokenFromHeaders({
    origin: req.get("origin"),
    cookie: req.headers.cookie,
    authorization: req.get("authorization"),
  });
}
