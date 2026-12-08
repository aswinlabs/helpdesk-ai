import { Router } from "express";
import type { AppConfig } from "../config/env.js";
import type { AiProvider } from "../services/aiProvider.js";
import { createAuthRouter } from "./auth.js";
import { createChatRouter } from "./chat.js";
import { createHealthRouter } from "./health.js";
import { createTicketRouter } from "./tickets.js";

interface RouteDeps {
  config: AppConfig;
  aiProvider: AiProvider;
}

/** Mount all API route modules and unmatched API 404 fallback. */
export function createRoutes({ config, aiProvider }: RouteDeps): Router {
  const router = Router();

  router.get("/", (_req, res) => {
    res.status(200).type("html").send("<!doctype html><html><body><h1>Helpdesk AI</h1><p>Skeleton server running.</p></body></html>");
  });

  router.use("/health", createHealthRouter(aiProvider));
  router.use("/auth", createAuthRouter(config));
  router.use("/chat/tickets", createTicketRouter(config));
  router.use("/chat", createChatRouter(config, aiProvider));

  router.use(["/auth", "/chat"], (_req, res) => {
    res.status(404).json({
      error: { code: "NOT_FOUND", message: "Route not found" },
    });
  });

  return router;
}
