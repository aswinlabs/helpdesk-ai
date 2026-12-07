import { Router } from "express";
import mongoose from "mongoose";
import type { AppConfig } from "../config/env.js";

/** Shallow health check; always 200 while the process is up. */
export function createHealthRouter(config: AppConfig): Router {
  const router = Router();

  router.get("/", (_req, res) => {
    res.status(200).json({
      status: "ok",
      aiConfigured: config.AI_API_KEY.trim().length > 0,
      db: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
    });
  });

  return router;
}
