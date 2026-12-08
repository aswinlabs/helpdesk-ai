import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { SENSITIVE_DATA_MESSAGE } from "../src/lib/sensitiveData.js";
import { Conversation } from "../src/models/Conversation.js";
import { Ticket } from "../src/models/Ticket.js";
import { Usage } from "../src/models/Usage.js";
import { HANDOFF_LINE, NO_CALL_LINE, NO_INFO_LINE, REFUND_CALL_OFFER_LINE, REFUND_OFFER_LINE } from "../src/prompts/systemPrompt.js";
import { getCatalog, parseCatalog } from "../src/services/catalog.js";
import { testConfig } from "./setup.js";

async function setup(reply = "Plain answer", email = "cards@example.com", configured = true) {
  let calls = 0;
  const app = createApp({
    config: testConfig,
    aiProvider: {
      isConfigured: () => configured,
      async generateReply() {
        calls += 1;
        return { content: reply };
      },
    },
  });
  const signup = async (address: string) => {
    const agent = request.agent(app);
    await agent.post("/auth/signup").send({ email: address, password: "password123" }).expect(201);
    return agent;
  };
  return { agent: await signup(email), signup, calls: () => calls };
}

const send = (message: string, extra: object = {}) => ({ message, requestId: randomUUID(), ...extra });

describe("catalog", () => {
  it("reads four categories and twelve products from the KB", () => {
    const catalog = getCatalog();
    expect([...catalog.keys()]).toEqual(["Bags", "Drinkware", "Apparel", "Accessories"]);
    expect([...catalog.values()].flat()).toHaveLength(12);
    expect(catalog.get("Bags")![0]).toEqual({
      sku: "NS-1001",
      name: "Summit Daypack 20L",
      price: "$49.00",
      colors: ["black", "olive"],
      detail: "water-resistant nylon, laptop sleeve",
    });
  });

  it("rejects a malformed product line", () => {
    expect(() => parseCatalog("## Bags\n- NS-1001 | Daypack | $49.00")).toThrow("Malformed product line");
  });
});

describe("product cards", () => {
  it.each([
    ['{"outcome":"catalog"}', "categories"],
    ['{"outcome":"products","category":"Bags"}', "products"],
    ['```json\n{"outcome":"products","category":"Bags"}\n```', "products"],
  ])("saves the same cards for send, replay and history from %s", async (proposal, type) => {
    const { agent, calls } = await setup(proposal);
    const body = send("Show me things");
    const first = await agent.post("/chat/send").send(body).expect(200);
    expect(first.body.messages[1].ui.type).toBe(type);
    expect(first.body.messages[0]).not.toHaveProperty("ui");

    await agent.post("/chat/send").send(body).expect(200, first.body);
    const history = await agent.get(`/chat/history/${first.body.conversationId}`).expect(200);
    expect(history.body.conversation.messages).toEqual(first.body.messages);
    expect(calls()).toBe(1);
  });

  it("never builds cards for an unknown category", async () => {
    const { agent } = await setup('{"outcome":"products","category":"Tents"}');
    const res = await agent.post("/chat/send").send(send("Show me tents")).expect(200);
    expect(res.body.messages[1].content).toBe(NO_INFO_LINE);
    expect(res.body.messages[1]).not.toHaveProperty("ui");
  });

  it("answers a tapped category without an AI key, call or quota", async () => {
    const { agent, calls } = await setup("unused", "tap@example.com", false);
    const typed = send("Show me Bags");
    const body = { ...typed, category: "Bags" };
    const first = await agent.post("/chat/send").send(body).expect(200);
    expect(first.body.messages[1].ui.products).toHaveLength(3);
    expect(first.body.messages[1].content).toContain("Summit Daypack 20L (NS-1001), $49.00");
    await agent.post("/chat/send").send(body).expect(200, first.body);
    await agent.post("/chat/send").send(typed).expect(409);
    expect(calls()).toBe(0);
    expect(await Usage.countDocuments()).toBe(0);
  });

  it("rejects replaying a typed message as a category tap", async () => {
    const { agent, calls } = await setup();
    const body = send("Show me Bags");
    await agent.post("/chat/send").send(body).expect(200);
    await agent.post("/chat/send").send({ ...body, category: "Bags" }).expect(409);
    expect(calls()).toBe(1);
  });

  it.each([
    ["Show me Tents", "Tents"],
    ["Anything else", "Bags"],
  ])("rejects the category request %s / %s", async (message, category) => {
    const { agent } = await setup();
    await agent.post("/chat/send").send(send(message, { category })).expect(400);
    expect(await Conversation.countDocuments()).toBe(0);
  });
});

describe("refund tickets", () => {
  async function offer() {
    const context = await setup('{"outcome":"ticket_form"}');
    const res = await context.agent.post("/chat/send").send(send("yes")).expect(200);
    const message = res.body.messages[1];
    expect(message.ui).toEqual({ type: "refund_help" });
    const body = {
      conversationId: res.body.conversationId as string,
      messageId: message.id as string,
      orderNumber: "10482",
      description: "No refund yet",
    };
    return { ...context, body };
  }

  it("asks before showing the form", async () => {
    const { agent } = await setup('{"outcome":"refund_help"}');
    const res = await agent.post("/chat/send").send(send("Where is my refund?")).expect(200);
    expect(res.body.messages[1].content).toBe(REFUND_OFFER_LINE);
    expect(res.body.messages[1]).not.toHaveProperty("ui");
  });

  it.each([
    ["refund_call", REFUND_CALL_OFFER_LINE],
    ["no_call", NO_CALL_LINE],
  ])("says calls can't be arranged for %s, without a form", async (outcome, line) => {
    const { agent } = await setup(`{"outcome":"${outcome}"}`);
    const res = await agent.post("/chat/send").send(send("Please call me")).expect(200);
    expect(res.body.messages[1].content).toBe(line);
    expect(res.body.messages[1]).not.toHaveProperty("ui");
  });

  it("creates one ticket and shows it when the chat is reopened", async () => {
    const { agent, body } = await offer();
    const first = await agent.post("/chat/tickets").send(body).expect(201);
    expect(first.body.ticket.id).toMatch(/^RF-[0-9A-F]{16}$/);

    const again = await agent.post("/chat/tickets").send({ ...body, description: "Edited" }).expect(200);
    expect(again.body).toEqual({ ticket: first.body.ticket, created: false });
    await agent.post("/chat/tickets")
      .send({ ...body, conversationId: "000000000000000000000000" }).expect(404);
    expect(await Ticket.countDocuments()).toBe(1);

    const history = await agent.get(`/chat/history/${body.conversationId}`).expect(200);
    expect(history.body.conversation.messages[1].ui.ticket).toEqual(first.body.ticket);
  });

  it.each([
    ["orderNumber", "4111-1111-1111-1111"],
    ["orderNumber", "gsk_SyntheticOnly123456"],
    ["description", "My password is synthetic-password!"],
    ["description", "-----BEGIN PRIVATE KEY-----\nsynthetic-only"],
  ])("rejects sensitive %s before ticket writes (case %#)", async (field, value) => {
    const { agent, body } = await offer();
    const invalid = { ...body, [field]: value };
    const expected = { error: { code: "VALIDATION_ERROR", message: SENSITIVE_DATA_MESSAGE } };
    await agent.post("/chat/tickets").send(invalid).expect(400, expected);
    expect(await Ticket.countDocuments()).toBe(0);
    const result = await agent.post("/chat/tickets").send({ ...body, orderNumber: "NS-1001" }).expect(201);
    expect(Object.keys(result.body.ticket).sort()).toEqual(["createdAt", "id"]);
    await agent.post("/chat/tickets").send(invalid).expect(400, expected);
    expect((await Ticket.findOne().orFail()).orderNumber).toBe("NS-1001");
  });

  it("keeps one record when two submissions arrive together", async () => {
    const { agent, body } = await offer();
    const [a, b] = await Promise.all([
      agent.post("/chat/tickets").send(body),
      agent.post("/chat/tickets").send(body),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(a.body.ticket.id).toBe(b.body.ticket.id);
    expect(await Ticket.countDocuments()).toBe(1);
  });

  it("refuses another user, a signed-out visitor and a message without an offer", async () => {
    const { agent, signup, body } = await offer();
    const other = await signup("other@example.com");
    await other.post("/chat/tickets").send(body).expect(404);

    await other.post("/auth/logout").expect(200);
    await other.post("/chat/tickets").send(body).expect(401);

    const conversation = await Conversation.findById(body.conversationId).orFail();
    await agent.post("/chat/tickets").send({ ...body, messageId: String(conversation.messages[0]._id) }).expect(404);
    expect(await Ticket.countDocuments()).toBe(0);
  });

  it.each([
    { orderNumber: "1" },
    { description: "  " },
    { description: "x".repeat(501) },
    { description: "bad\uD800text" },
    { description: "bad\u009Btext" },
    { description: "\u200D\uFE0F" },
    { description: "bad\u202Etext" },
    { orderNumber: "10\n482" },
    { orderNumber: "NS-\u20661001" },
    { messageId: "nope" },
    { userId: "000000000000000000000000" },
  ])("rejects %j", async (change) => {
    const { agent, body } = await offer();
    await agent.post("/chat/tickets").send({ ...body, ...change }).expect(400);
    expect(await Ticket.countDocuments()).toBe(0);
  });

  it("keeps a personal return question as a text handoff", async () => {
    const { agent } = await setup('{"outcome":"handoff"}');
    const res = await agent.post("/chat/send").send(send("Can I return my order?")).expect(200);
    expect(res.body.messages[1].content).toBe(HANDOFF_LINE);
    expect(res.body.messages[1]).not.toHaveProperty("ui");
  });
});
