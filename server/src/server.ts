import "dotenv/config";
import { createApp } from "./app.js";
import { parseEnv } from "./config/env.js";
import { connectDB, disconnectDB } from "./db/connect.js";
import { User } from "./models/User.js";

async function start(): Promise<void> {
  const env = parseEnv();
  await connectDB(env.MONGODB_URI);
  await User.init();
  console.log("Connected to MongoDB");

  const app = createApp({ config: env });
  const server = app.listen(env.PORT, (err) => {
    if (err) {
      console.error("Failed to bind port:", err.message);
      process.exit(1);
    }
    console.log(`Server listening on port ${env.PORT} (aiConfigured=${env.AI_API_KEY.trim().length > 0})`);
  });

  let shuttingDown = false;
  async function shutdown(signal: string): Promise<void> {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received, shutting down`);
    setTimeout(() => process.exit(1), 8000).unref();
    server.close(async () => {
      try {
        await disconnectDB();
      } finally {
        process.exit(0);
      }
    });
  }

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

start().catch((err) => {
  console.error("Failed to start server:", err instanceof Error ? err.message : err);
  process.exit(1);
});
