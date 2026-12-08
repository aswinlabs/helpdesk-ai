import { Router } from "express";
import mongoose from "mongoose";
import type { AiProvider } from "../services/aiProvider.js";

/** Shallow health check; always 200 while the process is up. */
export function createHealthRouter(aiProvider: AiProvider): Router {
  const router = Router();

  router.get("/", (_req, res) => {
    res.status(200).json({
      status: "ok",
      aiConfigured: aiProvider.isConfigured(),
      db: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
    });
  });

  return router;
}
