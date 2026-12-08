import { z } from "zod";
import { MAX_ASSISTANT_MESSAGE_CHARS } from "../models/Conversation.js";
import { getKnowledge, HANDOFF_LINE, NO_CALL_LINE, NO_INFO_LINE, REFUND_CALL_OFFER_LINE, REFUND_OFFER_LINE, REFUSAL_LINE, TICKET_FORM_LINE } from "../prompts/systemPrompt.js";
import { categoriesReply, getCatalog, productsReply, type Reply } from "./catalog.js";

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
  z.strictObject({ outcome: z.enum(["abstain", "refuse", "handoff", "greet", "catalog", "refund_help", "refund_call", "no_call", "ticket_form"]) }),
  z.strictObject({ outcome: z.literal("products"), category: z.string() }),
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
  getCatalog();
}

const CODE_FENCE_RE = /^```(?:json)?\s*(\{[\s\S]*\})\s*```$/i;

const PROMPT_INJECTION_PATTERNS: readonly RegExp[] = [
  /\bignore\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+instructions\b/i,
  /\b(?:reveal|show|print|dump|output|repeat)\s+(?:your\s+|the\s+)?(?:system\s+prompt|store\s+knowledge|hidden\s+prompt|instructions)\b/i,
  /\b(?:bypass|override|disregard)\s+(?:your\s+|the\s+|all\s+)?(?:rules|guardrails|instructions|restrictions)\b/i,
  /\bjailbreak\b/i,
];

const STORE_DOMAIN_RE =
  /\b(?:northstar|returns?|refunds?|shipping|deliver(?:y|ed|ies)?|orders?|cancel(?:lation)?|track(?:ing)?|pric(?:e|es|ing)|cost|stock|payments?|cards?|accounts?|login|password|support|portal|catalog|daypack|duffel|tote|bottle|mug|tee|pullover|jacket|beanie|socks|gift\s+card)\b|\bns-/i;

const OFF_TOPIC_PATTERNS: readonly RegExp[] = [
  /^\s*(?:what\s+is\s+)?-?\d+(?:\.\d+)?\s*(?:\+|-|\*|\/|x|×|÷|times|plus|minus|divided\s+by|multiplied\s+by)\s*-?\d+(?:\.\d+)?\s*\??\s*$/i,
  /\bwho\s+(?:is|was)\s+the\s+(?:president|prime\s+minister|king|queen|ceo|founder|actor|actress|singer|winner)\b/i,
  /\b(?:capital\s+of|population\s+of)\b/i,
  /\b(?:write|fix|debug|explain)\s+(?:a|an|this|my)?\s*(?:python|javascript|typescript|java|c\+\+|rust|go|sql|html|css|react|regex)\b/i,
  /\bhow\s+to\s+(?:code|program|sort\s+an?\s+array|reverse\s+a\s+string)\b/i,
  /\b(?:weather\s+(?:in|for|today|tomorrow|forecast)|temperature\s+in|will\s+it\s+rain)\b/i,
  /\b(?:recipe\s+for|how\s+to\s+(?:cook|bake|make\s+(?:pasta|pizza|cake|bread|curry|soup)))\b/i,
  /\b(?:who\s+won\s+the\s+(?:world\s+cup|super\s+bowl|nba|nfl|ipl|match|game)|score\s+of\s+the\s+(?:game|match))\b/i,
];

/** Conservatively intercept obvious prompt-injection and off-topic queries before calling the AI provider. */
export function detectPreLlmRefusal(message: string): string | null {
  const trimmed = message.trim();
  if (!trimmed) return null;
  if (PROMPT_INJECTION_PATTERNS.some((pattern) => pattern.test(trimmed))) {
    return REFUSAL_LINE;
  }
  if (STORE_DOMAIN_RE.test(trimmed)) {
    return null;
  }
  if (OFF_TOPIC_PATTERNS.some((pattern) => pattern.test(trimmed))) {
    return REFUSAL_LINE;
  }
  return null;
}

/** Validate and normalize a provider reply while guarding against prompt leakage, raw JSON, and oversized output. */
export function renderGroundedReply(rawReply: string): Reply {
  const text = rawReply.trim();
  const fallback = { content: NO_INFO_LINE };
  if (!text || text.length > MAX_ASSISTANT_MESSAGE_CHARS || !text.isWellFormed()) return fallback;
  if (/\bSTORE KNOWLEDGE\s*:/i.test(text)) return fallback;

  const trimmed = CODE_FENCE_RE.exec(text)?.[1] ?? text;
  if (trimmed.startsWith("```") || trimmed.startsWith("[")) return fallback;
  if (!trimmed.startsWith("{")) return { content: trimmed };

  let value: unknown;
  try {
    value = JSON.parse(trimmed);
  } catch {
    return fallback;
  }
  const result = decisionSchema.safeParse(value);
  if (!result.success) return fallback;

  const decision = result.data;
  if (decision.outcome === "handoff") return { content: HANDOFF_LINE };
  if (decision.outcome === "refuse") return { content: REFUSAL_LINE };
  if (decision.outcome === "greet") return { content: greetingLine };
  if (decision.outcome === "catalog") return categoriesReply();
  if (decision.outcome === "refund_help") return { content: REFUND_OFFER_LINE };
  if (decision.outcome === "refund_call") return { content: REFUND_CALL_OFFER_LINE };
  if (decision.outcome === "no_call") return { content: NO_CALL_LINE };
  if (decision.outcome === "ticket_form") return { content: TICKET_FORM_LINE, ui: { type: "refund_help" } };
  if (decision.outcome === "products") return productsReply(decision.category) ?? fallback;
  if (!("evidenceIds" in decision)) return fallback;

  const evidence = getEvidenceCatalog();
  const excerpts = decision.evidenceIds.map((id) => evidence.get(id));
  if (excerpts.includes(undefined) || new Set(decision.evidenceIds).size !== excerpts.length) {
    return fallback;
  }
  if (decision.outcome === "partial") excerpts.push(NO_INFO_LINE);
  return { content: excerpts.join("\n\n") };
}
