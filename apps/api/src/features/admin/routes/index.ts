import { Router } from "express";
import { adminUserLimit } from "../../../middlewares/auth-rate-limit.ts";
import { adminMeHandler } from "../controllers/me.ts";
import { requireAdmin } from "../middlewares/require-admin.ts";

export const adminRouter: Router = Router();

adminRouter.use(requireAdmin(), adminUserLimit);

adminRouter.get("/me", adminMeHandler);
