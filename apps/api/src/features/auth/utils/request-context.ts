import type { Request } from "express";
import { forbidden } from "../../../errors/app-error.ts";
import type { AuthClient } from "../types.ts";
import { resolveWebClient } from "./cookies.ts";

const USER_AGENT_MAX_LENGTH = 512;

export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
}

export interface AuthRequestContext extends RequestMeta {
  client: AuthClient;
}

export function getRequestMeta(req: Request): RequestMeta {
  return {
    ip: req.ip ?? null,
    userAgent: req.get("user-agent")?.slice(0, USER_AGENT_MAX_LENGTH) ?? null,
  };
}

export function getAuthRequestContext(req: Request): AuthRequestContext {
  const origin = req.get("origin");
  const webClient = resolveWebClient(req);
  if (origin && !webClient) {
    throw forbidden("Origin not allowed", "ORIGIN_NOT_ALLOWED");
  }

  return { client: webClient ?? "mobile", ...getRequestMeta(req) };
}
