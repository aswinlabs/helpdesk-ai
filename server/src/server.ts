import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { connectDB } from "./db/connect.js";

async function start(): Promise<void> {
  await connectDB(env.MONGODB_URI);
  console.log("Connected to MongoDB");

  const app = createApp({ config: env });
  app.listen(env.PORT, () => {
    console.log(`Server listening on port ${env.PORT} (aiConfigured=${env.AI_API_KEY.trim().length > 0})`);
  });
}

start().catch((err) => {
  console.error("Failed to start server:", err instanceof Error ? err.message : err);
  process.exit(1);
});
