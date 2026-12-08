import { z } from "zod";
import { MAX_ASSISTANT_MESSAGE_CHARS } from "../models/Conversation.js";
import { getKnowledge, HANDOFF_LINE, NO_INFO_LINE, REFUSAL_LINE } from "../prompts/systemPrompt.js";

const policyQuestions = [
  ["Return window and eligibility", /\breturn (?:window|policy|eligibility|period|deadline)\b|\bhow (?:long|many days)\b.*\b(?:return|send (?:.* )?back)\b/],
  ["Return shipping and labels", /\b(?:return shipping|return labels?|prepaid labels?|return fees?|change.of.mind)\b/],
  ["Refund timing", /\brefund(?:s)?\b.*\b(?:time|timing|take|inspection|payment method|processing|policy)\b|\b(?:when|how (?:long|soon))\b.*\b(?:refunds?|money back)\b/],
  ["Exchanges and replacements", /\b(?:exchanges?|replacements?)\b/],
  ["Items that become defective later", /\bdefective\b.*\b(?:after|later)\b/],
  ["Standard shipping", /\bstandard (?:shipping|delivery)\b|\b(?:shipping (?:cost|fee|rates?)|free shipping)\b/],
  ["Express shipping", /\bexpress (?:shipping|delivery)\b|\bpo boxes?\b/],
  ["Delivery area", /\b(?:international|domestic|overseas)\b.*\b(?:ship(?:ping)?|deliver(?:y)?)\b|\b(?:ship|deliver)\b.*\b(?:internationally|overseas|abroad)\b|\bdelivery area\b/],
  ["Order tracking", /\b(?:track (?:my |an |the )?order|tracking link|dispatch confirmation)\b/],
  ["Damaged or missing items", /\b(?:damaged|missing) (?:item|items|parcel)\b/],
  ["Order cancellation", /\b(?:cancel (?:my |an |the )?order|(?:order )?cancellation policy)\b/],
  ["Payment methods", /\b(?:pay(?:ment)? methods?|pay with|accept (?:visa|mastercard|paypal|american express|gift cards?))\b/],
  ["Billing problems", /\b(?:duplicate|incorrect) charge\b/],
  ["Support hours and contact", /\b(?:support (?:hours|email|address)|contact support|email address for support)\b/],
  ["Account and login", /\b(?:log ?in|sign ?up|forgot (?:my )?password|account help)\b/],
] as const;

const returnOrRefund = /\b(?:return(?:s|ing)?|refund(?:s|ed|ing)?|money back|send (?:.+ )?back|prepaid labels?)\b/;
const personalCasePatterns = [
  /\bmy (?:refunds?|returns?|money back)\b|\b(?:return|refund|send back) (?:my|this|that)\b|\b(?:this|my) (?:item|order|purchase|package)\b/,
  /\b(?:refund|return) status\b/,
  /\b(?:can|could|would|will) you (?:please )?(?:refund|return|issue|approve|process)\b/,
  /\b(?:can|could|may) i (?:get|have|receive|request) (?:a |my )?refund\b/,
  /\bi (?:want|need|would like) (?:to )?(?:a refund|a return|my money back|return|send .+ back)\b/,
  /\b(?:start|open|process) (?:a |the )?return for me\b/,
  /\b(?:refund me|give me (?:a refund|my money back)|(?:give|send|provide) me (?:a |the )?(?:return |prepaid )?label)\b/,
  /^(?:please )?(?:issue|process|approve) (?:a |my |the )?refund\b/,
];
const unsupportedReturnMethod = /\b(?:courier|pick[ -]?up)\b/;
const productQuestion = /\b(?:how much|prices?|costs?|details?|specs?|colou?rs?|sizes?|features?|capacity|materials?)\b/;
const greeting = /^(?:hi|hello|hey|thanks|thank you)[!.\s]*$/;
const greetingLine = "Hello! How can I help with a question about our store?";

const decisionSchema = z.discriminatedUnion("outcome", [
  z.strictObject({
    outcome: z.enum(["answer", "partial"]),
    evidenceIds: z.array(z.string()).min(1).max(3),
  }),
  z.strictObject({ outcome: z.enum(["abstain", "refuse", "handoff", "greet"]) }),
]);

interface Evidence {
  id: string;
  excerpt: string;
  matches: (question: string) => boolean;
}

let catalog: readonly Evidence[] | undefined;

function getEvidenceCatalog(): readonly Evidence[] {
  if (catalog) return catalog;

  const kb = getKnowledge("");
  const sections = new Map<string, string>();
  for (const block of kb.split(/(?=^#{1,2} )/m)) {
    const section = /^## ([^\n]+)\n\n([\s\S]+)$/u.exec(block);
    if (!section) continue;
    const [, id, excerpt] = section;
    if (sections.has(id)) throw new Error("Duplicate evidence section in the KB");
    sections.set(id, excerpt.trim());
  }
  const policies = policyQuestions.map(([id, pattern]) => {
    const excerpt = sections.get(id);
    if (!excerpt) throw new Error(`Missing KB evidence section: ${id}`);
    return { id, excerpt, matches: (question: string) => pattern.test(question) };
  });
  const currency = "Prices are in USD.";
  if (!kb.includes(currency)) throw new Error("Missing product currency evidence in the KB");
  const products = [...kb.matchAll(/^- (NS-\d{4}) \| ([^|\n]+) \| \$[^\n]+$/gm)].map(([line, id, name]) => ({
    id,
    excerpt: line.slice(2) + ". " + currency,
    matches: (question: string) => {
      const mentionedSkus = question.match(/\bns-\d+\b/g);
      return productQuestion.test(question) && (mentionedSkus
        ? mentionedSkus.includes(id.toLowerCase())
        : question.includes(name.trim().toLowerCase()));
    },
  }));
  if (!products.length || new Set(products.map(({ id }) => id)).size !== products.length) {
    throw new Error("Missing or duplicate product SKU evidence in the KB");
  }
  catalog = [...policies, ...products];
  return catalog;
}

export function initializeGrounding(): void {
  getEvidenceCatalog();
}

/** Render only server-owned text. Provider output is an untrusted decision. */
export function renderGroundedReply(question: string, rawDecision: string): string {
  const normalized = question.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
  const isReturnOrRefund = returnOrRefund.test(normalized);
  if (isReturnOrRefund && personalCasePatterns.some((pattern) => pattern.test(normalized))) return HANDOFF_LINE;
  if (isReturnOrRefund && unsupportedReturnMethod.test(normalized)) return NO_INFO_LINE;
  if (rawDecision.length > MAX_ASSISTANT_MESSAGE_CHARS) return NO_INFO_LINE;

  let value: unknown;
  try {
    value = JSON.parse(rawDecision);
  } catch {
    return NO_INFO_LINE;
  }
  const result = decisionSchema.safeParse(value);
  if (!result.success) return NO_INFO_LINE;

  const decision = result.data;
  if (decision.outcome === "handoff") return isReturnOrRefund ? HANDOFF_LINE : NO_INFO_LINE;
  if (decision.outcome === "refuse") return REFUSAL_LINE;
  if (decision.outcome === "greet") return greeting.test(normalized) ? greetingLine : NO_INFO_LINE;
  if (!("evidenceIds" in decision)) return NO_INFO_LINE;

  const eligible = new Map(getEvidenceCatalog().filter(({ matches }) => matches(normalized))
    .map(({ id, excerpt }) => [id, excerpt]));
  const excerpts = decision.evidenceIds.map((id) => eligible.get(id));
  if (excerpts.some((excerpt) => !excerpt) || new Set(decision.evidenceIds).size !== excerpts.length) {
    return NO_INFO_LINE;
  }
  if (decision.outcome === "partial") excerpts.push(NO_INFO_LINE);
  return excerpts.join("\n\n");
}
