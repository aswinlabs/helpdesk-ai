import { z } from "zod";
import { MAX_ASSISTANT_MESSAGE_CHARS } from "../models/Conversation.js";
import { getKnowledge, HANDOFF_LINE, NO_INFO_LINE, REFUSAL_LINE } from "../prompts/systemPrompt.js";

const requiredHeadings = [
  "Return window and eligibility",
  "Return shipping and labels",
  "Refund timing",
  "Exchanges and replacements",
  "Items that become defective later",
  "Standard shipping",
  "Express shipping",
  "Delivery area",
  "Order tracking",
  "Damaged or missing items",
  "Order cancellation",
  "Payment methods",
  "Billing problems",
  "Support hours and contact",
  "Account and login",
];

const greetingLine = "Hello! How can I help with a question about our store?";

const decisionSchema = z.discriminatedUnion("outcome", [
  z.strictObject({
    outcome: z.enum(["answer", "partial"]),
    evidenceIds: z.array(z.string()).min(1).max(3),
  }),
  z.strictObject({ outcome: z.enum(["abstain", "refuse", "handoff", "greet"]) }),
]);

let catalog: ReadonlyMap<string, string> | undefined;

function getEvidenceCatalog(): ReadonlyMap<string, string> {
  if (catalog) return catalog;

  const kb = getKnowledge("");
  const evidence = new Map<string, string>();
  for (const block of kb.split(/(?=^#{1,2} )/m)) {
    const section = /^## ([^\n]+)(?:\n|$)([\s\S]*)$/u.exec(block);
    if (!section) continue;
    const [, id, excerpt] = section;
    if (evidence.has(id)) throw new Error("Duplicate evidence section in the KB");
    evidence.set(id, excerpt.trim());
  }
  for (const id of requiredHeadings) {
    if (!evidence.get(id)) throw new Error(`Missing KB evidence section: ${id}`);
  }

  const currency = "Prices are in USD.";
  if (!kb.includes(currency)) throw new Error("Missing product currency evidence in the KB");
  const products = [...kb.matchAll(/^- (NS-\d{4}) \| [^|\n]+ \| \$[^\n]+$/gm)];
  if (!products.length) throw new Error("Missing or duplicate product SKU evidence in the KB");
  for (const [line, id] of products) {
    if (evidence.has(id)) throw new Error("Missing or duplicate product SKU evidence in the KB");
    evidence.set(id, line.slice(2) + ". " + currency);
  }

  catalog = evidence;
  return catalog;
}

export function initializeGrounding(): void {
  getEvidenceCatalog();
}

/** Validate and normalize a provider reply while guarding against prompt leakage, raw JSON, and oversized output. */
export function renderGroundedReply(rawReply: string): string {
  const trimmed = rawReply.trim();
  if (!trimmed || trimmed.length > MAX_ASSISTANT_MESSAGE_CHARS || !trimmed.isWellFormed()) {
    return NO_INFO_LINE;
  }
  if (trimmed.includes("STORE KNOWLEDGE:")) return NO_INFO_LINE;

  if (trimmed.startsWith("{")) {
    let value: unknown;
    try {
      value = JSON.parse(trimmed);
    } catch {
      return NO_INFO_LINE;
    }
    const result = decisionSchema.safeParse(value);
    if (!result.success) return NO_INFO_LINE;

    const decision = result.data;
    if (decision.outcome === "handoff") return HANDOFF_LINE;
    if (decision.outcome === "refuse") return REFUSAL_LINE;
    if (decision.outcome === "greet") return greetingLine;
    if (!("evidenceIds" in decision)) return NO_INFO_LINE;

    const evidence = getEvidenceCatalog();
    const excerpts = decision.evidenceIds.map((id) => evidence.get(id));
    if (excerpts.includes(undefined) || new Set(decision.evidenceIds).size !== excerpts.length) {
      return NO_INFO_LINE;
    }
    if (decision.outcome === "partial") excerpts.push(NO_INFO_LINE);
    return excerpts.join("\n\n");
  }

  return trimmed;
}
