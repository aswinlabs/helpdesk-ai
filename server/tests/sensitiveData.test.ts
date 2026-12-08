import { describe, expect, it } from "vitest";
import { containsSensitiveData } from "../src/lib/sensitiveData.js";

describe("sensitive data detection", () => {
  it.each([
    ["undelimited Visa test number", "4111111111111111"],
    ["spaced card", "4111 1111 1111 1111"],
    ["hyphenated Amex test number", "3782-822463-10005"],
    ["Unicode card", "４１１１‑１１１１‑１１１１‑１１１１"],
    ["card beside an order ID", "Order 10482 card 4111 1111 1111 1111"],
    ["disclosed password", "My password is synthetic-password!"],
    ["quoted password", '{"password": "test-only-phrase"}'],
    ["API key prefix", "sk-proj-SyntheticOnly123456"],
    ["labeled API key", "OPENAI_API_KEY=opaque-demo"],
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
    "How can I update my API key?",
    "Call +1 (415) 555-0132 on 2026-12-08.",
    "Order 4111111111111112",
    "0000000000000000",
    "26b1b9d2-ff86-4cb3-9ce8-7617e4690190",
  ])("allows %s", (text) => expect(containsSensitiveData(text)).toBe(false));
});
