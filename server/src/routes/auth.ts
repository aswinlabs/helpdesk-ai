import { timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import bcrypt from "bcryptjs";
import { Router, type CookieOptions, type Request, type Response } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { isHttpsOrigin, type AppConfig } from "../config/env.js";
import { AppError } from "../lib/AppError.js";
import { isDuplicateKeyError } from "../lib/isDuplicateKeyError.js";
import { hasUnsafeTextControls } from "../lib/textControls.js";
import { requireAuth } from "../middleware/auth.js";
import { User, type UserDoc } from "../models/User.js";

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const BCRYPT_ROUNDS = 10;
const DUMMY_PASSWORD = "dummy-password-not-a-real-credential";

const authBodySchema = z.object({
  email: z.string().trim().max(254, "Email must be at most 254 characters").email("Valid email is required").toLowerCase(),
  password: z.string().refine((val) => {
    const bytes = Buffer.byteLength(val, "utf8");
    return bytes >= 8 && bytes <= 72;
  }, "Password must be between 8 and 72 bytes"),
});

// Existing hashes may come from passwords accepted before the signup rule changed.
const signupBodySchema = authBodySchema.extend({
  password: authBodySchema.shape.password.refine(
    (value) => value.isWellFormed() && !hasUnsafeTextControls(value) && !/[\t\r\n]/.test(value),
    "Password must contain well-formed Unicode without control characters",
  ),
});

function getCookieOptions(config: AppConfig): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttpsOrigin(config.APP_ORIGIN),
    maxAge: config.JWT_TTL_MS,
    path: "/",
  };
}

function serializeUser(user: UserDoc) {
  return {
    id: user._id.toString(),
    email: user.email,
    createdAt: user.createdAt,
  };
}

function sendAuthResponse(
  res: Response,
  status: number,
  user: UserDoc,
  config: AppConfig,
  cookieOpts: CookieOptions
): void {
  const token = jwt.sign({ sub: user._id.toString(), tv: user.tokenVersion ?? 0 }, config.JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: Math.floor(config.JWT_TTL_MS / 1000),
  });
  res.cookie("token", token, cookieOpts);
  res.status(status).json({ user: serializeUser(user) });
}

function hasMatchingProxySecret(supplied: string | undefined, expected: string): boolean {
  if (!expected || !supplied) return false;
  const suppliedBuf = Buffer.from(supplied, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  return suppliedBuf.length === expectedBuf.length && timingSafeEqual(suppliedBuf, expectedBuf);
}

/** Resolve the rate-limit key from the verified Worker client IP header when present, else req.ip. */
function resolveRateLimitKey(req: Request, proxyClientIpSecret: string): string {
  if (hasMatchingProxySecret(req.get("x-proxy-secret"), proxyClientIpSecret)) {
    const forwardedIp = req.get("x-real-client-ip")?.trim() ?? "";
    if (isIP(forwardedIp) !== 0) {
      return ipKeyGenerator(forwardedIp);
    }
  }
  return ipKeyGenerator(req.ip ?? "");
}

function createAuthLimiter(maxAttempts: number, skipSuccessfulRequests: boolean, proxyClientIpSecret: string) {
  return rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    limit: maxAttempts,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests,
    keyGenerator: (req) => resolveRateLimitKey(req, proxyClientIpSecret),
    handler: (_req, _res, next) => {
      next(new AppError(429, "RATE_LIMITED", "Too many attempts, please try again later"));
    },
  });
}

/** Auth routes: signup, login, logout, and current user (/auth/me). */
export function createAuthRouter(config: AppConfig): Router {
  const router = Router();
  const cookieOpts = getCookieOptions(config);
  const bcryptRounds = config.NODE_ENV === "test" ? 4 : BCRYPT_ROUNDS;
  const authLimit = config.NODE_ENV === "test" ? 100 : 10;
  const signupLimiter = createAuthLimiter(authLimit, false, config.PROXY_CLIENT_IP_SECRET);
  const loginLimiter = createAuthLimiter(authLimit, true, config.PROXY_CLIENT_IP_SECRET);
  const dummyHashPromise = bcrypt.hash(DUMMY_PASSWORD, bcryptRounds);
  dummyHashPromise.catch(() => {});

  router.post("/signup", signupLimiter, async (req, res, next) => {
    try {
      const { email, password } = signupBodySchema.parse(req.body);
      const passwordHash = await bcrypt.hash(password, bcryptRounds);

      let user: UserDoc;
      try {
        user = await User.create({ email, passwordHash });
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          throw new AppError(409, "EMAIL_TAKEN", "Email is already registered");
        }
        throw err;
      }

      sendAuthResponse(res, 201, user, config, cookieOpts);
    } catch (err) {
      next(err);
    }
  });

  router.post("/login", loginLimiter, async (req, res, next) => {
    try {
      const { email, password } = authBodySchema.parse(req.body);
      const user = await User.findOne({ email }).select("+passwordHash");

      if (!user) {
        await bcrypt.compare(password, await dummyHashPromise);
        throw new AppError(401, "UNAUTHORIZED", "Invalid email or password");
      }

      const match = await bcrypt.compare(password, user.passwordHash);
      if (!match) {
        throw new AppError(401, "UNAUTHORIZED", "Invalid email or password");
      }

      sendAuthResponse(res, 200, user, config, cookieOpts);
    } catch (err) {
      next(err);
    }
  });

  router.post("/logout", requireAuth(config.JWT_SECRET, true), async (req, res) => {
    if (req.user) await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });
    const { maxAge: _maxAge, ...clearOpts } = cookieOpts;
    res.clearCookie("token", clearOpts);
    res.status(200).json({ ok: true });
  });

  router.get("/me", requireAuth(config.JWT_SECRET), (req, res) => {
    res.status(200).json({ user: serializeUser(req.user!) });
  });

  return router;
}
