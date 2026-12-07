import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { parseEnv } from "../src/config/env.js";
import { connectDB, disconnectDB } from "../src/db/connect.js";
import { User } from "../src/models/User.js";

export const testConfig = parseEnv(process.env);

beforeAll(async () => {
  await connectDB(testConfig.MONGODB_URI);
  await User.init();
});

beforeEach(async () => {
  const collections = await mongoose.connection.db?.collections();
  if (collections) {
    await Promise.all(collections.map((c) => c.deleteMany({})));
  }
});

afterAll(async () => {
  await disconnectDB();
});
