import cookieParser from "cookie-parser";
import express, { type Express } from "express";
import helmet from "helmet";
import type { AppConfig } from "./config/env.js";
import { originCheck } from "./middleware/auth.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { createRoutes } from "./routes/index.js";
import { createOpenAiProvider, type AiProvider } from "./services/aiProvider.js";

interface AppDeps {
  config: AppConfig;
  aiProvider?: AiProvider;
}

/** Build the Express app with injected dependencies for runtime and tests. */
export function createApp({ config, aiProvider }: AppDeps): Express {
  const app = express();
  const resolvedAiProvider = aiProvider ?? createOpenAiProvider(config);

  app.set("trust proxy", config.TRUST_PROXY_HOPS);
  app.use(helmet());
  app.use(["/auth", "/chat"], (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.use(cookieParser());
  app.use(express.json({ limit: "64kb", inflate: false }));
  app.use(originCheck(config.APP_ORIGIN));

  app.use(createRoutes({ config, aiProvider: resolvedAiProvider }));

  app.use(errorHandler);
  return app;
}
