import type { CookieOptions, Request, Response } from "express";
import { env, isProduction } from "../../../config/env.ts";
import { SessionKind } from "../types.ts";
import type { AuthClient } from "../types.ts";

export type WebClient = Exclude<AuthClient, "mobile">;

const DEVICE_COOKIE_MAX_AGE_MS = 400 * 24 * 60 * 60 * 1000;

export function resolveWebClient(req: Request): WebClient | null {
  const origin = req.get("origin");
  if (!origin) return null;
  if (env.WEB_SELLER_ORIGINS.includes(origin)) return "seller";
  if (env.WEB_ADMIN_ORIGINS.includes(origin)) return "admin";
  return null;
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

export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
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

export function readBearerToken(req: Request): string | null {
  const header = req.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match?.[1] ?? null;
}

export type ExtractedSessionToken =
  | { token: string; kind: typeof SessionKind.mobile_bearer; client: null }
  | { token: string; kind: typeof SessionKind.web_cookie; client: WebClient };

export function extractSessionToken(
  req: Request,
): ExtractedSessionToken | null {
  const bearer = readBearerToken(req);
  if (bearer) {
    return { token: bearer, kind: SessionKind.mobile_bearer, client: null };
  }

  const client = resolveWebClient(req);
  if (!client) return null;
  const token = readCookie(req, sessionCookieName(client));
  return token ? { token, kind: SessionKind.web_cookie, client } : null;
}
