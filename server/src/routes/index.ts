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

  router.get("/", (_req, res) => {
    res.status(200).type("html").send("<!doctype html><html><body><h1>Helpdesk AI</h1><p>Skeleton server running.</p></body></html>");
  });

  router.get("/__ip", (req, res) => {
    res.status(200).json({
      ip: req.ip,
      forwardedFor: req.headers["x-forwarded-for"] ?? null,
    });
  });

  router.use("/health", createHealthRouter(config));
  router.use("/auth", createAuthRouter(config));

  router.use(["/auth", "/chat"], (_req, res) => {
    res.status(404).json({
      error: { code: "NOT_FOUND", message: "Route not found" },
    });
  });

  return router;
}
