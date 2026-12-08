import { ApiError } from '../api/http'

const MESSAGES: Record<string, string> = {
  NETWORK: "Can't reach the server. Check your connection and try again.",
  TIMEOUT: 'The request took too long. Try again.',
}

export function describeError(err: unknown): string {
  const message = err instanceof ApiError ? MESSAGES[err.code] : undefined
  return message ?? 'Something went wrong. Please try again.'
}
