import { rateLimit } from "express-rate-limit";
import { AppError } from "../errors/app-error.ts";
import { createRateLimitStore } from "../lib/rate-limit-store.ts";

export const apiRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 2000,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  store: createRateLimitStore("api"),
  passOnStoreError: true,
  handler: (_req, _res, next) => {
    next(
      new AppError(
        429,
        "RATE_LIMITED",
        "Too many requests, please try again later",
      ),
    );
  },
});
