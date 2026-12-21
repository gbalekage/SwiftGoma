import type { RequestHandler } from "express";
import { forbidden } from "../../../errors/app-error.ts";
import { UserRole } from "../../../generated/prisma/enums.ts";
import { getAuth, requireAuth } from "../../auth/middlewares/require-auth.ts";

const adminOnly = () => forbidden("Admin access only", "ADMIN_ONLY");

export function requireAdmin(): RequestHandler {
  const authenticate = requireAuth();
  return (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    authenticate(req, res, (err?: unknown) => {
      if (err) {
        next(err);
        return;
      }
      const auth = getAuth(res);
      if (auth.role !== UserRole.admin || auth.client !== "admin") {
        next(adminOnly());
        return;
      }
      next();
    });
  };
}
