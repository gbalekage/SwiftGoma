import type { ErrorRequestHandler } from "express";
import { isProduction } from "../config/env.ts";
import { AppError } from "../errors/app-error.ts";

type HttpError = Error & {
  status?: number;
  statusCode?: number;
  expose?: boolean;
  type?: string;
};

export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof AppError) {
    res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined && { details: err.details }),
      },
    });
    return;
  }

  const httpError = err as HttpError;
  const status = httpError.status ?? httpError.statusCode;
  if (typeof status === "number" && status >= 400 && status < 500) {
    res.status(status).json({
      error: {
        code: httpError.type
          ? httpError.type.toUpperCase().replaceAll(".", "_")
          : "BAD_REQUEST",
        message: httpError.expose ? httpError.message : "Invalid request",
      },
    });
    return;
  }

  req.log.error({ err }, "Unhandled error");
  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: isProduction
        ? "Internal server error"
        : String(httpError?.message ?? err),
    },
  });
};
