import { Router } from "express";
import { adminUserLimit } from "../../../middlewares/auth-rate-limit.ts";
import { adminMeHandler } from "../controllers/me.ts";
import {
  deleteUserHandler,
  getUserHandler,
  listUsersHandler,
  reactivateUserHandler,
  removeUserAvatarHandler,
  resetUserTwoFactorHandler,
  revokeUserSessionsHandler,
  suspendUserHandler,
} from "../controllers/users.ts";
import { requireAdmin } from "../middlewares/require-admin.ts";

export const adminRouter: Router = Router();

adminRouter.use(requireAdmin(), adminUserLimit);

adminRouter.get("/me", adminMeHandler);

adminRouter.get("/users", listUsersHandler);
adminRouter.get("/users/:id", getUserHandler);
adminRouter.post("/users/:id/suspend", suspendUserHandler);
adminRouter.post("/users/:id/reactivate", reactivateUserHandler);
adminRouter.post("/users/:id/sessions/revoke", revokeUserSessionsHandler);
adminRouter.post("/users/:id/two-factor/reset", resetUserTwoFactorHandler);
adminRouter.delete("/users/:id/avatar", removeUserAvatarHandler);
adminRouter.delete("/users/:id", deleteUserHandler);
