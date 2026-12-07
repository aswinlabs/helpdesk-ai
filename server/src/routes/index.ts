import { Router } from "express";
import type { AppConfig } from "../config/env.js";
import { createAuthRouter } from "./auth.js";
import { createHealthRouter } from "./health.js";

export interface RouteDeps {
  config: AppConfig;
}

/** Mount all API route modules and unmatched API 404 fallback. */
export function createRoutes({ config }: RouteDeps): Router {
  const router = Router();

  router.use("/health", createHealthRouter(config));
  router.use("/auth", createAuthRouter(config));

  router.use(["/auth", "/chat"], (_req, res) => {
    res.status(404).json({
      error: { code: "NOT_FOUND", message: "Route not found" },
    });
  });

  return router;
}
