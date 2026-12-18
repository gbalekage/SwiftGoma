import express, { Router } from "express";
import { AppError } from "../../errors/app-error.ts";

export const webhooksRouter: Router = Router();

webhooksRouter.use(express.raw({ type: () => true, limit: "1mb" }));

webhooksRouter.post("/mbiyopay", (_req, _res) => {
  throw new AppError(
    501,
    "NOT_IMPLEMENTED",
    "MbiyoPay webhook not implemented yet",
  );
});
