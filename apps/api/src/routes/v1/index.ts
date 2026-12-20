import { Router } from "express";
import { authRouter } from "../../features/auth/routes/index.ts";

export const v1Router: Router = Router();

v1Router.get("/", (_req, res) => {
  res.json({ version: "v1" });
});

v1Router.use("/auth", authRouter);
