import "dotenv/config";
import { z } from "zod";

const DEV_JWT_SECRET = "dev-only-secret-change-me-at-least-32-chars";

const DURATION_MULTIPLIERS = {
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
} as const;

/** Parse duration strings like "24h", "30m", "7d" into milliseconds. */
export function parseDurationMs(value: string): number {
  const match = /^(\d+)(s|m|h|d)$/.exec(value.trim());
  if (!match) {
    throw new Error(`Invalid duration format: "${value}" (expected e.g. 24h, 30m)`);
  }
  const amount = Number(match[1]);
  if (amount <= 0) {
    throw new Error(`Duration must be positive: "${value}"`);
  }
  return amount * DURATION_MULTIPLIERS[match[2] as keyof typeof DURATION_MULTIPLIERS];
}

/** Case-insensitive check for HTTPS origin URLs. */
export function isHttpsOrigin(origin: string): boolean {
  return origin.trim().toLowerCase().startsWith("https://");
}

function getMongoDbName(uri: string): string {
  const parsed = new URL(uri);
  return parsed.pathname.replace(/^\//, "");
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(3000),
    MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
    JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
    JWT_EXPIRES_IN: z.string().min(1).default("24h"),
    APP_ORIGIN: z
      .string()
      .url("APP_ORIGIN must be a valid URL")
      .refine((val) => {
        const protocol = new URL(val).protocol;
        return protocol === "http:" || protocol === "https:";
      }, "APP_ORIGIN must use http or https"),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),

    BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),

    AI_BASE_URL: z.string().url().default("https://api.groq.com/openai/v1"),
    AI_API_KEY: z.string().optional().default(""),
    AI_MODEL: z.string().min(1).default("openai/gpt-oss-20b"),
    AI_MAX_COMPLETION_TOKENS: z.coerce.number().int().positive().default(1024),
    AI_REASONING_EFFORT: z.string().optional().default(""),
    AI_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
    USER_DAILY_LIMIT: z.coerce.number().int().positive().default(10),
    GLOBAL_DAILY_LIMIT: z.coerce.number().int().positive().default(40),
  })
  .superRefine((data, ctx) => {
    if (isHttpsOrigin(data.APP_ORIGIN) && data.JWT_SECRET === DEV_JWT_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["JWT_SECRET"],
        message: "JWT_SECRET must not use the dev default when APP_ORIGIN is HTTPS",
      });
    }

    if (data.NODE_ENV === "test") {
      try {
        const dbName = getMongoDbName(data.MONGODB_URI);
        if (!dbName.endsWith("_test")) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["MONGODB_URI"],
            message: `Test database name must end with "_test" (got "${dbName}")`,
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

let loadedEnv: AppConfig;
try {
  loadedEnv = parseEnv();
} catch (err) {
  console.error(err instanceof Error ? err.message : "Invalid environment configuration");
  process.exit(1);
}

export const env: AppConfig = loadedEnv;
