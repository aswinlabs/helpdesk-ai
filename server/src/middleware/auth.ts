import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { AppError } from "../lib/AppError.js";
import { User, type UserDoc } from "../models/User.js";

const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

declare global {
  namespace Express {
    interface Request {
      userId?: string;
      user?: UserDoc;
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
    if (origin === undefined) {
      next();
      return;
    }

    const requestHost = req.get("host");
    try {
      const url = new URL(origin);
      if (
        (url.protocol === "http:" || url.protocol === "https:") &&
        origin === url.origin &&
        (url.host === allowedHost || url.host === requestHost)
      ) {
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
export function requireAuth(jwtSecret: string, optional = false): RequestHandler {
  return (req, _res, next) => {
    const token = req.cookies?.token;
    if (typeof token !== "string" || token.length === 0) {
      next(optional ? undefined : new AppError(401, "UNAUTHORIZED", "Authentication required"));
      return;
    }

    try {
      const payload = jwt.verify(token, jwtSecret, { algorithms: ["HS256"] });
      const sub = typeof payload === "object" && payload !== null ? payload.sub : undefined;
      if (typeof sub !== "string" || !mongoose.isValidObjectId(sub)) {
        next(optional ? undefined : new AppError(401, "UNAUTHORIZED", "Invalid authentication token"));
        return;
      }
      return Promise.resolve().then(async () => {
        const user = await User.findById(sub).select("-passwordHash");
        if (!user) return next(optional ? undefined : new AppError(401, "UNAUTHORIZED", "Authentication required"));
        const version = typeof payload === "object" && "tv" in payload ? payload.tv : 0;
        if (version !== (user.tokenVersion ?? 0)) {
          return next(optional ? undefined : new AppError(401, "UNAUTHORIZED", "Invalid or expired authentication token"));
        }
        req.user = user;
        req.userId = sub;
        next();
      });
    } catch {
      next(optional ? undefined : new AppError(401, "UNAUTHORIZED", "Invalid or expired authentication token"));
    }
  };
}
