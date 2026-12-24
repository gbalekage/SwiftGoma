import type { RequestHandler } from "express";
import type { AppError } from "../../../errors/app-error.ts";
import type { UserRole } from "../../../generated/prisma/enums.ts";
import { getAuth } from "../../auth/middlewares/require-auth.ts";

export function requireRole(
  roles: readonly UserRole[],
  error: () => AppError,
): RequestHandler {
  return (_req, res, next) => {
    if (!roles.includes(getAuth(res).role)) {
      next(error());
      return;
    }
    next();
  };
}
