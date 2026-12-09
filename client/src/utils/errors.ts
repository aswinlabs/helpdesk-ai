import { ApiError } from '../api/http'

const FALLBACK_MESSAGE = 'Something went wrong. Please try again.'
const RETRYABLE_CODES = new Set(['NETWORK', 'TIMEOUT', 'BUSY'])

export function formatDailyLimitReset(now = new Date()): string {
  const nextMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0,
    0,
  )
  const totalMinutes = Math.max(1, Math.ceil((nextMidnight - now.getTime()) / 60_000))
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`
  if (hours > 0) return `${hours}h`
  return `${minutes}m`
}

export function isRetryable(err: unknown): boolean {
  if (!(err instanceof ApiError) || err.code === 'AI_NOT_CONFIGURED') return false
  return RETRYABLE_CODES.has(err.code) || err.status >= 500
}

export function describeError(err: unknown, context?: 'sign-in'): string | null {
  if (!(err instanceof ApiError)) return FALLBACK_MESSAGE

  switch (err.code) {
    case 'NETWORK':
      return "Can't reach the server. Check your connection and try again."
    case 'TIMEOUT':
    case 'AI_TIMEOUT':
      return 'The request took too long. Try again.'
    case 'UNAUTHORIZED':
      return context === 'sign-in' ? 'Invalid email or password.' : null
    case 'EMAIL_TAKEN':
      return 'That email already has an account.'
    case 'VALIDATION_ERROR':
      return err.message
    case 'PAYLOAD_TOO_LARGE':
      return 'That request is too large. Shorten your message and try again.'
    case 'INVALID_REQUEST':
      return 'The server could not read the request.'
    case 'FORBIDDEN':
      return "The server refused a request from this site."
    case 'NOT_FOUND':
    case 'INVALID_ID':
      return "We couldn't find what you asked for."
    case 'REQUEST_CONFLICT':
      return 'That request was already used. Send your message again.'
    case 'RATE_LIMITED':
      return 'Too many attempts. Wait a few minutes.'
    case 'BUSY':
      return "We're busy right now. Try again in a minute."
    case 'DAILY_LIMIT':
      return `You've used your messages for today. Resets in ${formatDailyLimitReset()}.`
    case 'CONVERSATION_FULL':
      return 'This chat is full. Start a new one.'
    case 'CONVERSATION_UPDATED':
      return 'This chat changed. Reload it and check the latest message.'
    case 'AI_NOT_CONFIGURED':
      return "The assistant isn't available right now."
    case 'AI_PROVIDER_ERROR':
      return 'The assistant could not reply. Try again.'
    case 'SERVICE_UNAVAILABLE':
      return 'The service is temporarily unavailable. Please try again in a moment.'
    default:
      return err.status >= 502 && err.status <= 504
        ? 'The service is temporarily unavailable. Please try again in a moment.'
        : FALLBACK_MESSAGE
  }
}
