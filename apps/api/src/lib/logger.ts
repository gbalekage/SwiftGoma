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
  ],
  ...(!isProduction && {
    transport: { target: "pino-pretty", options: { colorize: true } },
  }),
});
