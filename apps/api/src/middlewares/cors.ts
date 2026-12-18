import cors from "cors";
import { env } from "../config/env.ts";

export const corsMiddleware = cors({
  origin: env.CORS_ORIGINS.length > 0 ? env.CORS_ORIGINS : false,
  credentials: true,
  exposedHeaders: ["X-Request-Id"],
  maxAge: 600,
});
