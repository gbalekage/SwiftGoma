import compression from "compression";
import express, { type Express, type Request, type Response } from "express";
import helmet from "helmet";
import { env } from "./config/env.ts";
import { corsMiddleware } from "./middlewares/cors.ts";
import { errorHandler } from "./middlewares/error-handler.ts";
import { httpLogger } from "./middlewares/http-logger.ts";
import { apiRateLimit } from "./middlewares/rate-limit.ts";
import { routeNotFound } from "./middlewares/route-not-found.ts";
import { v1Router } from "./routes/v1/index.ts";
import { webhooksRouter } from "./routes/webhooks/index.ts";

export const app: Express = express();

app.set("trust proxy", env.TRUST_PROXY);

app.use(httpLogger);
app.use(helmet());
app.use(corsMiddleware);
app.use(compression());

app.use("/webhooks", webhooksRouter);

app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req: Request, res: Response) => {
  res.json({ status: "ok" });
});

app.use("/api", apiRateLimit);
app.use("/api/v1", v1Router);

app.use(routeNotFound);
app.use(errorHandler);
