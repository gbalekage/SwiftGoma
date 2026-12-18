import express, { type Express, type Request, type Response } from "express";
import { errorHandler } from "./middlewares/error-handler.ts";
import { routeNotFound } from "./middlewares/route-not-found.ts";
import { v1Router } from "./routes/v1/index.ts";

export const app: Express = express();

app.disable("x-powered-by");
app.use(express.json());

app.get("/health", (_req: Request, res: Response) => {
  res.json({ status: "ok" });
});

app.use("/api/v1", v1Router);

v1Router.get("/debug-sentry", () => {
  throw new Error("Sentry test error");
});

app.use(routeNotFound);
app.use(errorHandler);
