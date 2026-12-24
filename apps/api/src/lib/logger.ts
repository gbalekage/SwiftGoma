import { pino } from "pino";
import { env, isProduction } from "../config/env.ts";

export const logger = pino({
  level: env.LOG_LEVEL,
  redact: [
    "req.headers.authorization",
    "req.headers.cookie",
    'res.headers["set-cookie"]',
    "req.body.password",
    "req.body.currentPassword",
    "req.body.newPassword",
    "*.password",
    "*.currentPassword",
    "*.newPassword",
    "req.body.code",
    "req.body.pendingToken",
    "req.body.recoveryCode",
    "req.body.matchCode",
    "req.body.idToken",
    "req.body.identityToken",
    "req.body.authorizationCode",
    "req.body.response",
    "req.body.newEmail",
    'req.headers["cf-turnstile-response"]',
    "*.pendingToken",
    "*.recoveryCode",
    "*.idToken",
    "*.identityToken",
    "*.authorizationCode",
  ],
  ...(!isProduction && {
    transport: { target: "pino-pretty", options: { colorize: true } },
  }),
});
