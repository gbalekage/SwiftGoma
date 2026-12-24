import express, {
  type ErrorRequestHandler,
  type RequestHandler,
} from "express";
import { AVATAR_POLICY } from "../config/users-policy.ts";
import { avatarTooLarge } from "../utils/user-errors.ts";

export const readAvatarBody: RequestHandler = express.raw({
  type: [...AVATAR_POLICY.contentTypes],
  limit: AVATAR_POLICY.maxBytes,
});

export const avatarBodyError: ErrorRequestHandler = (err, _req, _res, next) => {
  const type = (err as { type?: unknown } | null)?.type;
  next(type === "entity.too.large" ? avatarTooLarge() : err);
};
