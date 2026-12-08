import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { parseEnv } from "../src/config/env.js";
import { connectDB, disconnectDB } from "../src/db/connect.js";
import { Conversation } from "../src/models/Conversation.js";
import { Ticket } from "../src/models/Ticket.js";
import { Usage } from "../src/models/Usage.js";
import { User } from "../src/models/User.js";

const config = parseEnv(process.env);
const mongoUri = new URL(config.MONGODB_URI);
const databaseName = `helpdesk_${randomUUID()}_test`;
mongoUri.pathname = `/${databaseName}`;
export const testConfig = Object.freeze({ ...config, MONGODB_URI: mongoUri.href });

export function assertSafeTestDatabase(uri: URL, name: string): void {
  const testName = /^helpdesk_[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}_test$/;
  if (uri.protocol !== "mongodb:" || !testName.test(name) || uri.pathname !== `/${name}`) {
    throw new Error("Unsafe test database");
  }
}

beforeAll(async () => {
  assertSafeTestDatabase(mongoUri, databaseName);
  await connectDB(testConfig.MONGODB_URI);
  await Promise.all([User.init(), Conversation.init(), Usage.init(), Ticket.init()]);
});

beforeEach(async () => {
  const db = mongoose.connection.db;
  if (db) {
    assertSafeTestDatabase(mongoUri, db.databaseName);
    const collections = await db.collections();
    await Promise.all(collections.map((c) => c.deleteMany({})));
  }
});

afterAll(async () => {
  try {
    const db = mongoose.connection.db;
    if (db) {
      assertSafeTestDatabase(mongoUri, db.databaseName);
      await db.dropDatabase();
    }
  } finally {
    await disconnectDB();
  }
});
