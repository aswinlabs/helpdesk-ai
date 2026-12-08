import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import type { AppConfig } from "../src/config/env.js";
import { AppError } from "../src/lib/AppError.js";
import { Usage } from "../src/models/Usage.js";
import type { AiProvider } from "../src/services/aiProvider.js";
import { getQuotaKeys, reserveQuota } from "../src/services/quota.js";
import { testConfig } from "./setup.js";

function makeApp(overrides: Partial<AppConfig> = {}, provider: Partial<AiProvider> = {}) {
  const aiProvider: AiProvider = {
    isConfigured: () => true,
    generateReply: async () => ({ content: "Fake support reply" }),
    ...provider,
  };
  return createApp({ config: { ...testConfig, ...overrides }, aiProvider });
}

async function signup(app: ReturnType<typeof createApp>, email: string) {
  const agent = request.agent(app);
  const res = await agent.post("/auth/signup").send({ email, password: "password123" });
  expect(res.status).toBe(201);
  return { agent, userId: res.body.user.id as string };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Quota", () => {
  it("concurrent first reservations of a key are not reported as DAILY_LIMIT", async () => {
    for (let round = 0; round < 10; round++) {
      await Usage.deleteMany({});
      const userId = new mongoose.Types.ObjectId().toString();
      const results = await Promise.allSettled(
        Array.from({ length: 20 }, () => reserveQuota(userId, 100, 100, new Date()))
      );
      expect(results.filter((r) => r.status === "rejected")).toHaveLength(0);
      expect((await Usage.findById(getQuotaKeys(userId).userKey).lean())?.count).toBe(20);
    }
  });

  it("a 429 after UTC midnight releases the day that was reserved", async () => {
    const beforeMidnight = new Date();
    beforeMidnight.setUTCHours(23, 59, 59, 0);
    const afterMidnight = new Date(beforeMidnight.getTime() + 2000);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(beforeMidnight);

    const app = makeApp(
      {},
      {
        generateReply: async () => {
          vi.setSystemTime(afterMidnight);
          // Another request has already reserved one global unit on the new day.
          const { globalKey, expiresAt } = getQuotaKeys("other", afterMidnight);
          await Usage.create({ _id: globalKey, count: 1, expiresAt });
          throw new AppError(429, "BUSY", "busy");
        },
      }
    );
    const { agent, userId } = await signup(app, "midnight@example.com");

    const res = await agent.post("/chat/send").send({ message: "Hello", requestId: randomUUID() });
    expect(res.status).toBe(429);

    const oldDay = getQuotaKeys(userId, beforeMidnight);
    const newDay = getQuotaKeys(userId, afterMidnight);
    expect((await Usage.findById(oldDay.userKey).lean())?.count).toBe(0);
    expect((await Usage.findById(oldDay.globalKey).lean())?.count).toBe(0);
    expect((await Usage.findById(newDay.globalKey).lean())?.count).toBe(1);
  });

  it("logs a failed compensation and still releases the other unit on provider 429", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const app = makeApp({}, {
      generateReply: async () => {
        vi.spyOn(Usage, "updateOne").mockImplementationOnce(() => {
          throw new Error("private DB details");
        });
        throw new AppError(429, "BUSY", "busy");
      },
    });
    const { agent, userId } = await signup(app, "compensation@example.com");
    const { userKey, globalKey } = getQuotaKeys(userId);

    const res = await agent.post("/chat/send").send({ message: "Hello", requestId: randomUUID() });

    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe("BUSY");
    expect(log).toHaveBeenCalledExactlyOnceWith("Quota compensation failed:", "Error");
    expect((await Usage.findById(userKey).lean())?.count).toBe(1);
    expect((await Usage.findById(globalKey).lean())?.count).toBe(0);
  });
});
