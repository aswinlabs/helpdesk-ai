import bcrypt from "bcryptjs";
import { Router, type CookieOptions, type Response } from "express";
import rateLimit from "express-rate-limit";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { isHttpsOrigin, type AppConfig } from "../config/env.js";
import { AppError } from "../lib/AppError.js";
import { requireAuth } from "../middleware/auth.js";
import { User, type UserDoc } from "../models/User.js";

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const DUMMY_PASSWORD = "dummy-password-not-a-real-credential";

const authBodySchema = z.object({
  email: z.string().trim().max(254, "Email must be at most 254 characters").email("Valid email is required").toLowerCase(),
  password: z.string().refine((val) => {
    const bytes = Buffer.byteLength(val, "utf8");
    return bytes >= 8 && bytes <= 72;
  }, "Password must be between 8 and 72 bytes"),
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
  const token = jwt.sign({ sub: user._id.toString() }, config.JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: Math.floor(config.JWT_TTL_MS / 1000),
  });
  res.cookie("token", token, cookieOpts);
  res.status(status).json({ user: serializeUser(user) });
}

function createAuthLimiter(maxAttempts: number, skipSuccessfulRequests: boolean) {
  return rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    limit: maxAttempts,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests,
    handler: (_req, _res, next) => {
      next(new AppError(429, "RATE_LIMITED", "Too many attempts, please try again later"));
    },
  });
}

function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && (err as { code?: unknown }).code === 11000;
}

/** Auth routes: signup, login, logout, and current user (/auth/me). */
export function createAuthRouter(config: AppConfig): Router {
  const router = Router();
  const cookieOpts = getCookieOptions(config);
  const bcryptRounds = config.NODE_ENV === "test" ? 4 : 12;
  const authLimit = config.NODE_ENV === "test" ? 100 : 10;
  const signupLimiter = createAuthLimiter(authLimit, false);
  const loginLimiter = createAuthLimiter(authLimit, true);
  const dummyHashPromise = bcrypt.hash(DUMMY_PASSWORD, bcryptRounds);
  dummyHashPromise.catch(() => {});

  router.post("/signup", signupLimiter, async (req, res, next) => {
    try {
      const { email, password } = authBodySchema.parse(req.body);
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

  router.post("/logout", (_req, res) => {
    const { maxAge: _maxAge, ...clearOpts } = cookieOpts;
    res.clearCookie("token", clearOpts);
    res.status(200).json({ ok: true });
  });

  router.get("/me", requireAuth(config.JWT_SECRET), async (req, res, next) => {
    try {
      const user = await User.findById(req.userId);
      if (!user) {
        throw new AppError(401, "UNAUTHORIZED", "Authentication required");
      }
      res.status(200).json({ user: serializeUser(user) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
