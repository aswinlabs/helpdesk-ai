import { z } from "zod";

const DEV_JWT_SECRET = "dev-only-secret-change-me-at-least-32-chars";

const DURATION_MULTIPLIERS = {
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
} as const;

/** Parse duration strings like "24h", "30m", "7d" into milliseconds. */
function parseDurationMs(value: string): number {
  const match = /^(\d+)(s|m|h|d)$/.exec(value.trim());
  if (!match) {
    throw new Error("JWT_EXPIRES_IN must use a duration like 24h or 30m");
  }
  const durationMs = Number(match[1]) * DURATION_MULTIPLIERS[match[2] as keyof typeof DURATION_MULTIPLIERS];
  if (durationMs <= 0 || !Number.isSafeInteger(durationMs)) {
    throw new Error("JWT_EXPIRES_IN must be a positive duration within the safe integer range in milliseconds");
  }
  return durationMs;
}

/** Case-insensitive check for HTTPS origin URLs. */
export function isHttpsOrigin(origin: string): boolean {
  return origin.trim().toLowerCase().startsWith("https://");
}

function isLoopbackOrigin(origin: string): boolean {
  const url = URL.parse(origin);
  return url !== null && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
}

function getMongoDbName(uri: string): string {
  const parsed = new URL(uri);
  return parsed.pathname.replace(/^\//, "");
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
    JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
    JWT_EXPIRES_IN: z.string().min(1).default("24h"),
    APP_ORIGIN: z.url({ protocol: /^https?$/, error: "APP_ORIGIN must be a valid HTTP or HTTPS URL" }),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
    PROXY_CLIENT_IP_SECRET: z.string().trim().optional().default(""),

    AI_BASE_URL: z.string().url().refine((value) => {
      const url = URL.parse(value);
      return url !== null && !/[?#]/.test(value) && (
        url.protocol === "https:" ||
        (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
      );
    }, "AI_BASE_URL must use HTTPS or loopback HTTP, with no query or fragment").default("https://api.groq.com/openai/v1"),
    AI_API_KEY: z.string().optional().default(""),
    AI_MODEL: z.string().min(1).default("openai/gpt-oss-20b"),
    AI_MAX_COMPLETION_TOKENS: z.coerce.number().int().positive().default(1024),
    AI_REASONING_EFFORT: z.string().optional().default(""),
    AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(30000),
    USER_DAILY_LIMIT: z.coerce.number().int().positive().default(200),
    GLOBAL_DAILY_LIMIT: z.coerce.number().int().positive().default(400),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production" && data.JWT_SECRET.trim().length < 32) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["JWT_SECRET"],
        message: "JWT_SECRET must be at least 32 characters",
      });
    }

    if (data.NODE_ENV === "production" && !isHttpsOrigin(data.APP_ORIGIN) && !isLoopbackOrigin(data.APP_ORIGIN)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["APP_ORIGIN"],
        message: "APP_ORIGIN must use HTTPS in production (except loopback for local Docker testing)",
      });
    }

    if ((data.NODE_ENV === "production" || isHttpsOrigin(data.APP_ORIGIN)) && data.JWT_SECRET.trim() === DEV_JWT_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["JWT_SECRET"],
        message: "JWT_SECRET must not use the dev default in production or when APP_ORIGIN is HTTPS",
      });
    }

    if (data.NODE_ENV === "test") {
      try {
        const dbName = getMongoDbName(data.MONGODB_URI);
        if (!dbName.endsWith("_test")) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["MONGODB_URI"],
            message: 'Test database name must end with "_test"',
          });
        }
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["MONGODB_URI"],
          message: "Invalid MONGODB_URI",
        });
      }
    }
  });

export type AppConfig = Readonly<z.infer<typeof envSchema> & { JWT_TTL_MS: number }>;

/** Validate raw environment variables into a frozen AppConfig. */
export function parseEnv(raw: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${JSON.stringify(parsed.error.flatten().fieldErrors)}`);
  }

  const jwtTtlMs = parseDurationMs(parsed.data.JWT_EXPIRES_IN);
  return Object.freeze({ ...parsed.data, JWT_TTL_MS: jwtTtlMs });
}
