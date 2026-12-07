import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 15000,
    env: {
      NODE_ENV: "test",
      PORT: "3000",
      MONGODB_URI: "mongodb://127.0.0.1:27017/helpdesk_test",
      JWT_SECRET: "test-secret-must-be-at-least-32-characters-long",
      JWT_EXPIRES_IN: "24h",
      APP_ORIGIN: "http://localhost:5173",
      TRUST_PROXY_HOPS: "0",
      BCRYPT_ROUNDS: "4",
      AUTH_RATE_LIMIT_MAX: "100",
      AI_BASE_URL: "https://api.groq.com/openai/v1",
      AI_API_KEY: "",
      AI_MODEL: "openai/gpt-oss-20b",
      AI_MAX_COMPLETION_TOKENS: "1024",
      AI_REASONING_EFFORT: "low",
      AI_TIMEOUT_MS: "30000",
      USER_DAILY_LIMIT: "10",
      GLOBAL_DAILY_LIMIT: "40",
    },
  },
});
