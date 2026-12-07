import "dotenv/config";
import { z } from "zod";

const DEV_JWT_SECRET = "dev-only-secret-change-me-at-least-32-chars";

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(3000),
    MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
    JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
    APP_ORIGIN: z.string().url("APP_ORIGIN must be a valid URL"),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),

    AI_BASE_URL: z.string().url().default("https://api.groq.com/openai/v1"),
    AI_API_KEY: z.string().optional().default(""),
    AI_MODEL: z.string().min(1).default("openai/gpt-oss-20b"),
    USER_DAILY_LIMIT: z.coerce.number().int().positive().default(10),
    GLOBAL_DAILY_LIMIT: z.coerce.number().int().positive().default(40),
  })
  .superRefine((data, ctx) => {
    if (data.APP_ORIGIN.startsWith("https://") && data.JWT_SECRET === DEV_JWT_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["JWT_SECRET"],
        message: "JWT_SECRET must not use the dev default when APP_ORIGIN is HTTPS",
      });
    }
  });

export type AppConfig = z.infer<typeof envSchema>;

/** Validate raw environment variables into typed AppConfig. */
export function parseEnv(raw: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    console.error("Invalid environment configuration:", parsed.error.flatten().fieldErrors);
    process.exit(1);
  }
  return parsed.data;
}

export const env = parseEnv();
