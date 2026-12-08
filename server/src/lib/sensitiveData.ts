// Shared by the server and browser. Keep server configuration out of this module.
export const SENSITIVE_DATA_MESSAGE =
  "Remove passwords, full payment card numbers, API keys, tokens, or private keys before submitting.";

const PRIVATE_KEY_RE = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/i;
const TOKEN_RE =
  /\b(?:eyJ[A-Za-z0-9_-]{3,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]*|(?:Bearer|Basic)[ \t]+[\w~+./=-]{16,}|(?:sk[-_]|rk_(?:live|test)_|gsk_|gh[pousr]_|github_pat_|glpat-|xox[baprs]-|AIza|npm_|hf_|(?:AKIA|ASIA))[A-Za-z0-9_-]{12,}|SG\.[\w-]{16,}\.[\w-]{16,})/i;
const CREDENTIAL_URL_RE = /\b[a-z][a-z0-9+.-]*:\/\/[^/\s:@]+:[^/\s@]+@/i;
const CREDENTIAL_LABEL =
  String.raw`(?:password|passwd|pwd|jwt|(?:[\w]+[_-])?(?:api|access|auth|refresh|session|client|jwt)[ _-]*(?:key|token|secret)|secret[ _-]*key)`;
const ASSIGNED_CREDENTIAL_RE = new RegExp(
  String.raw`\b${CREDENTIAL_LABEL}["']?\s*[:=]\s*["'\x60]?[^\s"'\x60,;]`, "iu",
);
const STATED_CREDENTIAL_RE = new RegExp(
  String.raw`\b${CREDENTIAL_LABEL}\s+is\s+[:=]?\s*(["'\x60]?[^\s"'\x60,;]+)`, "giu",
);
const CREDENTIAL_STATUS_RE =
  /^(?:incorrect|invalid|wrong|expired|forgotten|missing|required|private|hidden|masked|blank|empty|rejected|disabled|locked|compromised|leaked|case-(?:in)?sensitive|not|too)[.!?]?$/i;

const CARD_LAYOUT_RE =
  /(?<!\d)(?:\d{13,19}|(?:\d{4}(?:[\s\p{Pd}]+\d{4}){3}|\d{4}[\s\p{Pd}]+\d{6}[\s\p{Pd}]+\d{4,5})(?:[\s\p{Pd}]+(\d{1,3}))?)(?!\d)/gu;
const LABELLED_ENTROPY_TOKEN_RE = /\b(?:password|passwd|pwd|secret|token|key|credential|auth)\s+([A-Za-z0-9_+/=-]{16,})/gi;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIN_SECRET_ENTROPY = 3.5;

function passesLuhn(digits: string): boolean {
  if (/^0+$/.test(digits)) return false;
  let sum = 0;
  let double = false;
  for (let index = digits.length - 1; index >= 0; index--) {
    const digit = Number(digits[index]) * (double ? 2 : 1);
    sum += digit > 9 ? digit - 9 : digit;
    double = !double;
  }
  return sum % 10 === 0;
}

function containsPaymentCard(text: string): boolean {
  for (const [match, suffix] of text.matchAll(CARD_LAYOUT_RE)) {
    const digits = match.replace(/\D/g, "");
    // A short group after a complete card number may be the expiration month.
    const baseDigits = suffix ? digits.slice(0, -suffix.length) : digits;
    if (passesLuhn(baseDigits) || (suffix && passesLuhn(digits))) {
      return true;
    }
  }
  return false;
}

function shannonEntropy(value: string): number {
  const counts = new Map<string, number>();
  for (const ch of value) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  let entropy = 0;
  for (const count of counts.values()) {
    const p = count / value.length;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

function hasMultipleCharClasses(value: string): boolean {
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[_+/=-]/].filter((re) => re.test(value)).length;
  return classes >= 2;
}

function containsLabelledHighEntropyToken(text: string): boolean {
  for (const [, token] of text.matchAll(LABELLED_ENTROPY_TOKEN_RE)) {
    if (!UUID_RE.test(token) && hasMultipleCharClasses(token) && shannonEntropy(token) >= MIN_SECRET_ENTROPY) {
      return true;
    }
  }
  return false;
}

export function containsSensitiveData(input: string): boolean {
  const text = input.normalize("NFKC").replace(/\p{Cf}/gu, "");
  return PRIVATE_KEY_RE.test(text) ||
    TOKEN_RE.test(text) ||
    CREDENTIAL_URL_RE.test(text) ||
    ASSIGNED_CREDENTIAL_RE.test(text) ||
    [...text.matchAll(STATED_CREDENTIAL_RE)].some(([, value]) => !CREDENTIAL_STATUS_RE.test(value)) ||
    containsPaymentCard(text) ||
    containsLabelledHighEntropyToken(text);
}
