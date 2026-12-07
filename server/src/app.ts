import cookieParser from "cookie-parser";
import express, { type Express } from "express";
import helmet from "helmet";
import type { AppConfig } from "./config/env.js";
import { originCheck } from "./middleware/auth.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { createRoutes } from "./routes/index.js";

export interface AppDeps {
  config: AppConfig;
  aiProvider?: unknown;
}

/** Build the Express app with injected dependencies for runtime and tests. */
export function createApp({ config }: AppDeps): Express {
  const app = express();

  app.set("trust proxy", config.TRUST_PROXY_HOPS);
  app.use(helmet());
  app.use(["/auth", "/chat"], (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.use(cookieParser());
  app.use(express.json({ limit: "64kb" }));
  app.use(originCheck(config.APP_ORIGIN));

  app.use(createRoutes({ config }));

  app.use(errorHandler);
  return app;
}
