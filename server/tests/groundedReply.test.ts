import { describe, expect, it } from "vitest";
import { getLocalChatReply } from "../src/services/groundedReply.js";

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
