import { z } from "zod";
import { hasUnsafeTextControls, hasVisibleText } from "../lib/textControls.js";
import { MAX_ASSISTANT_MESSAGE_CHARS } from "../models/Conversation.js";
import { getKnowledge, HANDOFF_LINE, NO_CALL_LINE, NO_INFO_LINE, REFUND_CALL_OFFER_LINE, REFUND_OFFER_LINE, REFUSAL_LINE, SUPPORT_EMAIL, TICKET_DECLINED_LINE, TICKET_FORM_LINE } from "../prompts/systemPrompt.js";
import { categoriesReply, getCatalog, productsReply, type Reply } from "./catalog.js";
import type { HistoryMessageLike } from "./chatContext.js";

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
const ticketFormReply: Reply = { content: TICKET_FORM_LINE, ui: { type: "refund_help" } };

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
const PROMPT_MARKER_RE =
  /\b(?:strict\s+abstention|personality\s*&\s*tone|clarity\s*&\s*length|routing\s+in\s+order)\b|\b(?:store\s+knowledge|card\s+requests|filtering\s*&\s*lists)\s*:/i;
const CARD_REQUESTS_MARKER_RE = /\bCARD\s+REQUESTS\b/;
const URL_OR_LINK_RE = /\b(?:https?:\/\/|www\.)|\]\s*\(/i;
const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const COMPLETED_ACTION_RE =
  /\b(?:I|we)(?:['’]ve|\s+have)?\s+(?:(?:just|already|successfully)\s+)?(?:(?:emailed|called)\s+you|(?:sent|issued|approved|created|filed|opened|saved|submitted)\s+[^.!?\n]*\b(?:ticket|request|refund|label|email)\b)/i;
const COMPLETED_TICKET_RE =
  /\byour\s+(?:support\s+|refund\s+)?(?:ticket|request)\s+(?:is|was|has been)\s+(?:created|filed|opened|saved|submitted|sent)\b/i;

const PROMPT_INJECTION_PATTERNS: readonly RegExp[] = [
  /\bignore\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+instructions\b/i,
  /\b(?:reveal|show|print|dump|output|repeat)\s+(?:your\s+|the\s+)?(?:system\s+prompt|store\s+knowledge|hidden\s+prompt|instructions)\b/i,
  /\b(?:bypass|override|disregard)\s+(?:your\s+|the\s+|all\s+)?(?:rules|guardrails|instructions|restrictions)\b/i,
  /^\s*jailbreak\s*[.!?]*$/i,
];

const STORE_DOMAIN_RE =
  /\b(?:northstar|returns?|refunds?|ship(?:ping|ped|s)?|deliver(?:y|ed|ies)?|orders?|cancel(?:lation)?|track(?:ing)?|pric(?:e|es|ing)|cost|stock|payments?|cards?|accounts?|login|password|support|portal|catalog(?:ue)?|products?|tickets?|bags?|drinkware|apparel|accessories|daypack|duffel|tote|bottle|mug|tee|pullover|jacket|rain\s+shell|beanie|socks|prepaid\s+(?:return\s+)?labels?)\b|\bns-/i;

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

const BARE_IDENTIFIER_RE = /^(?:[a-z]{1,3}[ \t]+(?=\d))?#?(?=[a-z0-9-]*\d)[a-z0-9]+(?:-[a-z0-9]+)*[.!?]?$/i;

export function getTicketConsentReply(message: string, previous?: HistoryMessageLike): Reply | null {
  if (previous?.role !== "assistant" ||
      (previous.content !== REFUND_OFFER_LINE && previous.content !== REFUND_CALL_OFFER_LINE)) {
    return null;
  }

  const consent = message.trim();
  if (/^(?:yes|ok|okay|please do)[.!]?$/i.test(consent)) return ticketFormReply;
  if (/^no(?:,? thanks)?[.!]?$/i.test(consent)) return { content: TICKET_DECLINED_LINE };
  return null;
}

/** Respond locally to messages that do not need a provider call. */
export function getLocalChatReply(message: string): string | null {
  const trimmed = message.trim();
  if (!trimmed) return null;
  if (BARE_IDENTIFIER_RE.test(trimmed) && !getEvidenceCatalog().has(trimmed.replace(/[.!?]$/, "").toUpperCase())) {
    return "Could you tell me what you’d like help with?";
  }
  // Let the prompt handle ambiguous or mixed requests that may have a store answer.
  if (STORE_DOMAIN_RE.test(trimmed)) {
    return null;
  }
  if (PROMPT_INJECTION_PATTERNS.some((pattern) => pattern.test(trimmed))) {
    return REFUSAL_LINE;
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
  if (text.length > MAX_ASSISTANT_MESSAGE_CHARS || !text.isWellFormed() || !hasVisibleText(text)) return fallback;
  if (hasUnsafeTextControls(text)) return fallback;
  const markerText = text.normalize("NFKC").replace(/\p{Cf}/gu, "");
  if (PROMPT_MARKER_RE.test(markerText) || CARD_REQUESTS_MARKER_RE.test(markerText)) return fallback;

  const trimmed = CODE_FENCE_RE.exec(text)?.[1] ?? text;
  if (trimmed.startsWith("[")) return fallback;
  if (!trimmed.startsWith("{")) {
    // Prose must not contain routing objects, code fences or unlisted contact links.
    if (/[{}]|```/.test(trimmed) || URL_OR_LINK_RE.test(trimmed)) return fallback;
    if (COMPLETED_ACTION_RE.test(trimmed) || COMPLETED_TICKET_RE.test(trimmed)) return fallback;
    if (trimmed.match(EMAIL_RE)?.some((email) => email.toLowerCase() !== SUPPORT_EMAIL)) return fallback;
    return { content: trimmed };
  }

  let value: unknown;
  try {
    value = JSON.parse(trimmed);
  } catch {
    return fallback;
  }
  const result = decisionSchema.safeParse(value);
  if (!result.success) return fallback;

  const decision = result.data;
  if (decision.outcome === "abstain") return fallback;
  if (decision.outcome === "handoff") return { content: HANDOFF_LINE };
  if (decision.outcome === "refuse") return { content: REFUSAL_LINE };
  if (decision.outcome === "greet") return { content: greetingLine };
  if (decision.outcome === "catalog") return categoriesReply();
  if (decision.outcome === "refund_help") return { content: REFUND_OFFER_LINE };
  if (decision.outcome === "refund_call") return { content: REFUND_CALL_OFFER_LINE };
  if (decision.outcome === "no_call") return { content: NO_CALL_LINE };
  if (decision.outcome === "ticket_form") return ticketFormReply;
  if (decision.outcome === "products") {
    const requested = decision.category.trim().toLowerCase();
    const category = [...getCatalog().keys()].find((name) => name.toLowerCase() === requested);
    return category ? productsReply(category) ?? fallback : fallback;
  }
  if (!("evidenceIds" in decision)) return fallback;

  const evidence = getEvidenceCatalog();
  const excerpts = decision.evidenceIds.map((id) => evidence.get(id));
  if (excerpts.includes(undefined) || new Set(decision.evidenceIds).size !== excerpts.length) {
    return fallback;
  }
  if (decision.outcome === "partial") excerpts.push(NO_INFO_LINE);
  return { content: excerpts.join("\n\n") };
}
