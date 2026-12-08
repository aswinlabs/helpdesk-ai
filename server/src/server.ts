import "dotenv/config";
import type { Express } from "express";
import { createApp } from "./app.js";
import { parseEnv } from "./config/env.js";
import { connectDB, disconnectDB } from "./db/connect.js";
import { Conversation } from "./models/Conversation.js";
import { Ticket } from "./models/Ticket.js";
import { Usage } from "./models/Usage.js";
import { User } from "./models/User.js";
import { initializeGrounding } from "./services/groundedReply.js";

let server: ReturnType<Express["listen"]> | undefined;
let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, shutting down`);
  setTimeout(() => process.exit(1), 8000).unref();

  const disconnectAndExit = () => disconnectDB().then(() => process.exit(0), () => process.exit(1));
  if (server) {
    server.close(disconnectAndExit);
  } else {
    await disconnectAndExit();
  }
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("unhandledRejection", () => {
  console.error("Unhandled promise rejection");
  process.exit(1);
});

async function start(): Promise<void> {
  let env: ReturnType<typeof parseEnv>;
  try {
    env = parseEnv();
    initializeGrounding();
  } catch (err) {
    console.error("Failed to start server:", err instanceof Error ? err.message : "Invalid configuration");
    process.exit(1);
  }
  await connectDB(env.MONGODB_URI);
  await Promise.all([User.init(), Conversation.init(), Usage.init(), Ticket.init()]);
  console.log("Connected to MongoDB");

  const app = createApp({ config: env });
  server = app.listen(env.PORT, (err) => {
    if (err) {
      console.error("Failed to bind port:", err.name, "code" in err ? err.code : undefined);
      process.exit(1);
    }
    console.log(`Server listening on port ${env.PORT} (aiConfigured=${env.AI_API_KEY.trim().length > 0})`);
  });
}

start().catch((err: unknown) => {
  const error = err instanceof Error ? err : undefined;
  console.error("Failed to start server:", error?.name ?? "UnknownError", error && "code" in error ? error.code : undefined);
  process.exit(1);
});
