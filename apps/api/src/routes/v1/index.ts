import { Router } from "express";
import { adminRouter } from "../../features/admin/routes/index.ts";
import { authRouter } from "../../features/auth/routes/index.ts";
import { usersRouter } from "../../features/users/routes/index.ts";

export const v1Router: Router = Router();

v1Router.get("/", (_req, res) => {
  res.json({ version: "v1" });
});

v1Router.use("/auth", authRouter);
v1Router.use("/users", usersRouter);
v1Router.use("/admin", adminRouter);
