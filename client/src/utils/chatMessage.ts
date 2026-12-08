import type { ChatMessage } from '../api'

export const MAX_MESSAGE_CHARS = 2000

/** A history load can already contain messages returned by an in-flight send. */
export function mergeMessages(history: ChatMessage[], replies: ChatMessage[]): ChatMessage[] {
  if (!replies.length) return history
  const savedIds = new Set(history.map(({ id }) => id))
  return [...history, ...replies.filter(({ id }) => !savedIds.has(id))]
}

// Same set the server strips: tab, line feed and carriage return are kept.
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g
// With the u flag this matches only unpaired surrogates, which the server rejects.
const LONE_SURROGATE_RE = /\p{Surrogate}/gu

export function prepareMessage(
  input: string,
): { ok: true; text: string } | { ok: false; reason: 'empty' | 'too-long' } {
  const text = input.replace(LONE_SURROGATE_RE, '�').replace(CONTROL_CHARS_RE, '').trim()
  if (text === '') return { ok: false, reason: 'empty' }
  if (text.length > MAX_MESSAGE_CHARS) return { ok: false, reason: 'too-long' }
  return { ok: true, text }
}

/** A version 4 UUID. crypto.randomUUID exists only on HTTPS and localhost. */
export function createRequestId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()

  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** An order number typed as "order 10482" or "#10482", or an empty string. */
export function findOrderNumber(text: string): string {
  const found = /(?:\border\b(?:\s+(?:number\b|no\b\.?|id\b))?(?:\s+is\b)?\s*[:#]?\s*|#)([a-z0-9-]*\d{3}[a-z0-9-]*)/i.exec(text)?.[1]
  return found && found.length <= 40 ? found : ''
}
