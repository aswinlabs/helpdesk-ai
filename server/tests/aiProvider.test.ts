import { randomUUID } from "node:crypto";
import { createServer, type RequestListener } from "node:http";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import type { AppConfig } from "../src/config/env.js";
import { AppError } from "../src/lib/AppError.js";
import { Conversation } from "../src/models/Conversation.js";
import { NO_INFO_LINE } from "../src/prompts/systemPrompt.js";
import { Usage } from "../src/models/Usage.js";
import { createOpenAiProvider } from "../src/services/aiProvider.js";
import { getQuotaKeys } from "../src/services/quota.js";
import { testConfig } from "./setup.js";

const input = { messages: [{ role: "user" as const, content: "hi" }] };

async function signup(app: ReturnType<typeof createApp>, email: string) {
  const agent = request.agent(app);
  const res = await agent.post("/auth/signup").send({ email, password: "password123" });
  expect(res.status).toBe(201);
  return { agent, userId: res.body.user.id as string };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("AI adapter with mocked fetch", () => {
  const config: AppConfig = { ...testConfig, AI_API_KEY: "test-key" };
  const provider = createOpenAiProvider(config);

  const completion = (content: string, finish_reason = "stop") =>
    new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason }] }));

  const timeoutError = () =>
    Object.assign(new Error("The operation timed out"), { name: "TimeoutError" });

  function stubFetch(result: () => Promise<Response>) {
    vi.stubGlobal("fetch", vi.fn(result));
    vi.spyOn(console, "error").mockImplementation(() => {});
  }

  it.each([
    ["429", async () => new Response("upstream-secret", { status: 429 }), 429, "BUSY"],
    ["401", async () => new Response("upstream-secret", { status: 401 }), 502, "AI_PROVIDER_ERROR"],
    ["non-JSON", async () => new Response("<html>upstream-secret"), 502, "AI_PROVIDER_ERROR"],
    ["JSON null", async () => new Response("null"), 502, "AI_PROVIDER_ERROR"],
    ["object with numeric choice key", async () =>
      new Response('{"choices":{"0":{"message":{"content":"Answer"}}}}'), 502, "AI_PROVIDER_ERROR"],
    ["timeout", async () => Promise.reject(timeoutError()), 504, "AI_TIMEOUT"],
    [
      "timeout while reading the body",
      async () =>
        ({ ok: true, status: 200, json: () => Promise.reject(timeoutError()) }) as unknown as Response,
      504,
      "AI_TIMEOUT",
    ],
  ])("maps %s to a safe error", async (_name, result, statusCode, code) => {
    stubFetch(result);
    const err = await provider.generateReply(input).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err).toMatchObject({ statusCode, code });
    expect((err as AppError).message).not.toContain("upstream-secret");
  });

  it.each([
    ["an empty reply", () => completion("   ")],
    ["a blank reply after truncation", () => completion(" ".repeat(16000) + "Answer")],
    ["an upstream 503", () => new Response("Upstream unavailable", { status: 503 })],
  ])("%s returns 502 and persists nothing", async (_name, result) => {
    stubFetch(async () => result());
    const app = createApp({ config, aiProvider: provider });
    const { agent, userId } = await signup(app, "adapter@example.com");

    const res = await agent.post("/chat/send").send({ message: "Hello", requestId: randomUUID() });

    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("AI_PROVIDER_ERROR");
    expect(await Conversation.countDocuments({ userId })).toBe(0);
  });

  it.each([
    ['{"outcome":"answer","evidenceIds":["Return window and eligibility"]}', "Unused items in their original packaging may be returned within 30 days of delivery, counted from the delivery date."],
    ['{"outcome":"answer","evidenceIds":', NO_INFO_LINE],
  ])("handles non-blank content with finish_reason=length", async (content, expected) => {
    stubFetch(async () => completion(content, "length"));
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    const app = createApp({ config, aiProvider: provider });
    const { agent, userId } = await signup(app, "adapter-length@example.com");

    const res = await agent.post("/chat/send").send({ message: "What is your return window?", requestId: randomUUID() });
    expect(res.status).toBe(200);
    expect(res.body.messages[1].content).toBe(expected);
    expect((await Conversation.findOne({ userId }).lean())?.messages[1]?.content).toBe(expected);
    expect(log).toHaveBeenCalledWith("AI finish reason:", "length");
  });

  it("rejects content-filtered replies without changing the conversation or refunding quota", async () => {
    stubFetch(async () => completion("Fixture reply", "content_filter"));
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    const app = createApp({ config, aiProvider: provider });
    const { agent, userId } = await signup(app, "adapter-filtered@example.com");
    const conversation = await Conversation.create({
      userId,
      title: "Existing chat",
      messages: [{ role: "user", content: "Earlier question" }, { role: "assistant", content: "Earlier reply" }],
    });
    const before = await Conversation.findById(conversation._id).lean();

    const res = await agent.post("/chat/send").send({
      message: "Hello",
      requestId: randomUUID(),
      conversationId: conversation.id,
    });

    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("AI_PROVIDER_ERROR");
    expect(await Conversation.findById(conversation._id).lean()).toEqual(before);
    const { userKey, globalKey } = getQuotaKeys(userId);
    expect((await Usage.findById(userKey).lean())?.count).toBe(1);
    expect((await Usage.findById(globalKey).lean())?.count).toBe(1);
    expect(log).toHaveBeenCalledWith("AI finish reason:", "content_filter");
  });

  it("does not log the API key when fetch rejects the Authorization header", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    // The invalid header makes fetch throw before it opens a connection.
    const bad = createOpenAiProvider({
      ...config,
      AI_API_KEY: "sk-secret\nrest",
      AI_BASE_URL: "http://127.0.0.1:9",
    });
    await expect(bad.generateReply(input)).rejects.toMatchObject({ code: "AI_PROVIDER_ERROR" });
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain("sk-secret");
  });

  it("omits unsupported finish reasons from logs", async () => {
    stubFetch(async () => completion("Answer", "synthetic-diagnostic-marker"));
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    await expect(provider.generateReply(input)).resolves.toEqual({ content: "Answer" });
    expect(JSON.stringify(log.mock.calls)).not.toContain("synthetic-diagnostic-marker");
  });

  it("rejects a fake completion containing the configured credential", async () => {
    stubFetch(async () => completion(`Answer ${config.AI_API_KEY}`));
    await expect(provider.generateReply(input)).rejects.toMatchObject({
      statusCode: 502,
      code: "AI_PROVIDER_ERROR",
    });
  });

  it.each([
    ["4", { prompt_tokens: 12, cached_tokens: 4 }],
    ['"4"', { prompt_tokens: 12 }],
    ["1e999", { prompt_tokens: 12 }],
  ])("logs only finite numeric usage metrics with cached_tokens=%s", async (cachedTokens, expected) => {
    stubFetch(async () => new Response(
      `{"choices":[{"message":{"content":"Answer"},"finish_reason":17}],"usage":{"prompt_tokens":12,"completion_tokens":"upstream text","total_tokens":1e999,"other_tokens":99,"prompt_tokens_details":{"cached_tokens":${cachedTokens}}}}`
    ));
    const log = vi.spyOn(console, "info").mockImplementation(() => {});

    await expect(provider.generateReply(input)).resolves.toEqual({ content: "Answer" });
    expect(log).toHaveBeenCalledExactlyOnceWith("AI usage:", expected);
  });

  async function withHttpServer(handler: RequestListener, fn: (baseUrl: string) => Promise<void>) {
    const server = createServer(handler);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("Expected TCP address");
    try {
      await fn(`http://127.0.0.1:${addr.port}`);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }

  it("keeps the provider deadline active while reading a loopback response body", async () => {
    let stall = false;
    await withHttpServer((req, res) => {
      req.resume();
      res.writeHead(200, { "Content-Type": "application/json" });
      if (stall) {
        res.write('{"choices":');
        const finish = setTimeout(() => res.end('[{"message":{"content":"Too late"}}]}'), 2000);
        res.once("close", () => clearTimeout(finish));
      } else {
        res.end('{"choices":[{"message":{"content":"Loopback ok"}}]}');
      }
    }, async (baseUrl) => {
      const loopbackConfig = { ...config, AI_BASE_URL: baseUrl, AI_TIMEOUT_MS: 1000 };
      const app = createApp({ config: loopbackConfig, aiProvider: createOpenAiProvider(loopbackConfig) });
      const { agent, userId } = await signup(app, "body-timeout@example.com");
      const send = () => agent.post("/chat/send").send({ message: "Hello", requestId: randomUUID() });
      const complete = await send();
      expect(complete.status).toBe(200);
      expect(complete.body.messages[1].content).toBe("Loopback ok");

      stall = true;
      const timedOut = await send();
      expect(timedOut.status).toBe(504);
      expect(timedOut.body.error.code).toBe("AI_TIMEOUT");
      expect(await Conversation.countDocuments({ userId })).toBe(1);
      expect((await Conversation.findOne({ userId }).orFail()).messages).toHaveLength(2);
      const { userKey, globalKey } = getQuotaKeys(userId);
      expect((await Usage.findById(userKey).orFail()).count).toBe(2);
      expect((await Usage.findById(globalKey).orFail()).count).toBe(2);
    });
  });

  it("blocks HTTP redirects to a second loopback server and returns 502", async () => {
    let targetHits = 0;
    await withHttpServer((_req, res) => {
      targetHits += 1;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message: { content: "redirected" } }] }));
    }, async (targetUrl) => {
      await withHttpServer((_req, res) => {
        res.writeHead(302, { Location: `${targetUrl}/chat/completions` });
        res.end();
      }, async (redirectUrl) => {
        const loopbackProvider = createOpenAiProvider({ ...config, AI_BASE_URL: redirectUrl });
        await expect(loopbackProvider.generateReply(input)).rejects.toMatchObject({
          statusCode: 502,
          code: "AI_PROVIDER_ERROR",
        });
        expect(targetHits).toBe(0);
      });
    });
  });

  it("rejects oversized loopback responses over 256 KiB with 502 while normal responses succeed", async () => {
    let oversized = true;
    await withHttpServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      if (oversized) {
        res.end(JSON.stringify({ choices: [{ message: { content: "x".repeat(270 * 1024) } }] }));
      } else {
        res.end(JSON.stringify({ choices: [{ message: { content: "Loopback ok" }, finish_reason: "stop" }] }));
      }
    }, async (baseUrl) => {
      const loopbackProvider = createOpenAiProvider({ ...config, AI_BASE_URL: baseUrl });
      await expect(loopbackProvider.generateReply(input)).rejects.toMatchObject({
        statusCode: 502,
        code: "AI_PROVIDER_ERROR",
      });

      oversized = false;
      await expect(loopbackProvider.generateReply(input)).resolves.toEqual({ content: "Loopback ok" });
    });
  });
});
