import { describe, expect, it } from "vitest";
import { REFUND_OFFER_LINE, TICKET_FORM_LINE } from "../src/prompts/systemPrompt.js";
import { getLocalChatReply, getTicketConsentReply } from "../src/services/groundedReply.js";

describe("Refund ticket consent", () => {
  const offer = { role: "assistant", content: REFUND_OFFER_LINE } as const;

  it.each(["Yes.", "okay", "please do!"])("opens the form for %s after an offer", (message) => {
    expect(getTicketConsentReply(message, offer)).toEqual({ content: TICKET_FORM_LINE, ui: { type: "refund_help" } });
  });

  it.each(["Yes?", "Yes, if it is free", "No, but how long do refunds take?"])(
    "leaves %s for normal chat handling",
    (message) => expect(getTicketConsentReply(message, offer)).toBeNull(),
  );

  it("leaves a yes without an active assistant offer for normal chat handling", () => {
    expect(getTicketConsentReply("yes")).toBeNull();
    expect(getTicketConsentReply("yes", { role: "assistant", content: "Anything else?" })).toBeNull();
    expect(getTicketConsentReply("yes", { ...offer, role: "user" })).toBeNull();
  });
});

describe("Standalone chat identifiers", () => {
  it.each(["Gk 12566ffr18i", "12345", "Ab12-Cd34", "NS-2026-12345"])(
    "asks for context when the user sends %s",
    (message) => {
      expect(getLocalChatReply(message)).toBe("Could you tell me what you’d like help with?");
    },
  );

  it.each(["ns-1001?", "Where is order 12345?", "Can I return this after 30 days?", "Hi"])(
    "lets the provider handle %s",
    (message) => {
      expect(getLocalChatReply(message)).toBeNull();
    },
  );
});
