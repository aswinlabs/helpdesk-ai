import { describe, expect, it } from "vitest";
import { containsSensitiveData } from "../src/lib/sensitiveData.js";

describe("sensitive data detection", () => {
  it.each([
    ["undelimited Visa test number", "4111111111111111"],
    ["spaced Visa card", "4532 0151 1283 0366"],
    ["card copied with extra whitespace", "4111  1111 1111 1111"],
    ["card followed by an expiry date", "4111 1111 1111 1111 12/26"],
    ["hyphenated Visa card", "4532-0151-1283-0366"],
    ["contiguous Visa card", "4532015112830366"],
    ["spaced Amex test number", "3782 822463 10005"],
    ["hyphenated Amex test number", "3782-822463-10005"],
    ["19-digit card layout", "4532 0151 1283 0367 128"],
    ["Unicode card", "４１１１‑１１１１‑１１１１‑１１１１"],
    ["card beside an order ID", "Order 10482 card 4111 1111 1111 1111"],
    ["disclosed password", "My password is synthetic-password!"],
    ["quoted password", '{"password": "test-only-phrase"}'],
    ["API key prefix", "sk-proj-SyntheticOnly123456"],
    ["labeled API key", "OPENAI_API_KEY=opaque-demo"],
    ["unprefixed high-entropy secret near context", "use this key x9K2mP8qL4vR7wZ1aB"],
    ["credential-bearing URL", "mongodb://demo:synthetic-password@db.example.invalid/test"],
    ["opaque bearer", "Authorization: Bearer SyntheticOnly123456789"],
    ["JWT shape", "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.fake-signature"],
    ["PEM or SSH key", "-----BEGIN OPENSSH PRIVATE KEY-----\nsynthetic-only"],
    ["PGP key", "-----BEGIN PGP PRIVATE KEY BLOCK-----"],
  ])("flags %s", (_label, text) => expect(containsSensitiveData(text)).toBe(true));

  it.each([
    "Where is order NS-1001?",
    "Can I reset my password?",
    "My password is incorrect.",
    "My password is not working",
    "My password is case-sensitive. Why can’t I sign in?",
    "I forgot my password for order NS-2026-AB1234-5678.",
    "How can I update my API key?",
    "Call +1 (415) 555-0132 on 2026-12-08.",
    "order 482193 placed 2026-12-08",
    "Order 482193 2026 12 08 late",
    "5847291034 12 08 2026",
    "call +91 98950 74576",
    "4532 0151 1283 0367 123",
    "4111111111112",
    "Order 41111111111111119999",
    "Order 4111111111111112",
    "0000000000000000",
    "key 26b1b9d2-ff86-4cb3-9ce8-7617e4690190",
  ])("allows %s", (text) => expect(containsSensitiveData(text)).toBe(false));
});
