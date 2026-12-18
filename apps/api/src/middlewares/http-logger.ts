import { randomUUID } from "node:crypto";
import { pinoHttp } from "pino-http";
import { logger } from "../lib/logger.ts";

export const httpLogger = pinoHttp({
  logger,

  genReqId(req, res) {
    const incoming = req.headers["x-request-id"];
    const id =
      typeof incoming === "string" &&
      incoming.length > 0 &&
      incoming.length <= 128
        ? incoming
        : randomUUID();
    res.setHeader("X-Request-Id", id);
    return id;
  },

  customLogLevel(_req, res, err) {
    if (res.statusCode >= 500 || err) return "error";
    if (res.statusCode >= 400) return "warn";
    return "info";
  },

  autoLogging: {
    ignore: (req) => req.url === "/health",
  },
});
