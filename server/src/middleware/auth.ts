import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { AppError } from "../lib/AppError.js";

const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

/** Reject state-changing requests whose Origin host mismatches request Host and APP_ORIGIN. */
export function originCheck(appOrigin: string): RequestHandler {
  const allowedHost = new URL(appOrigin).host;

  return (req, _res, next) => {
    if (!MUTATION_METHODS.has(req.method)) {
      next();
      return;
    }

    const origin = req.headers.origin;
    if (!origin) {
      next();
      return;
    }

    const requestHost = req.get("host");
    try {
      const originHost = new URL(origin).host;
      if (originHost === allowedHost || (requestHost && originHost === requestHost)) {
        next();
        return;
      }
      next(new AppError(403, "FORBIDDEN", "Origin not allowed"));
    } catch {
      next(new AppError(403, "FORBIDDEN", "Origin not allowed"));
    }
  };
}

/** Verify HS256 JWT from the HttpOnly token cookie and attach req.userId. */
export function requireAuth(jwtSecret: string): RequestHandler {
  return (req, _res, next) => {
    const token = req.cookies?.token;
    if (typeof token !== "string" || token.length === 0) {
      next(new AppError(401, "UNAUTHORIZED", "Authentication required"));
      return;
    }

    try {
      const payload = jwt.verify(token, jwtSecret, { algorithms: ["HS256"] });
      const sub = typeof payload === "object" && payload !== null ? payload.sub : undefined;
      if (typeof sub !== "string" || !mongoose.isValidObjectId(sub)) {
        next(new AppError(401, "UNAUTHORIZED", "Invalid authentication token"));
        return;
      }
      req.userId = sub;
      next();
    } catch {
      next(new AppError(401, "UNAUTHORIZED", "Invalid or expired authentication token"));
    }
  };
}
