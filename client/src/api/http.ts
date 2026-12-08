export const REQUEST_TIMEOUT_MS = 10_000

export class ApiError extends Error {
  readonly status: number
  readonly code: string

  /** status is 0 when no response arrived. */
  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function toApiError(status: number, body: unknown): ApiError {
  const error = (body as { error?: { code?: unknown; message?: unknown } } | undefined)?.error
  if (typeof error?.code === 'string' && typeof error.message === 'string') {
    return new ApiError(status, error.code, error.message)
  }
  return new ApiError(status, 'UNKNOWN', `Unexpected response (${status})`)
}

/** A caller abort rejects with the signal's own reason, never with an ApiError. */
export async function request<T>(path: string, init: { signal?: AbortSignal } = {}): Promise<T> {
  const timeout = new AbortController()
  const timer = setTimeout(() => timeout.abort(), REQUEST_TIMEOUT_MS)
  const signal = init.signal ? AbortSignal.any([init.signal, timeout.signal]) : timeout.signal

  let response: Response
  let text: string
  try {
    response = await fetch(path, { credentials: 'include', signal })
    text = await response.text()
  } catch {
    init.signal?.throwIfAborted()
    if (timeout.signal.aborted) throw new ApiError(0, 'TIMEOUT', 'Request timed out')
    throw new ApiError(0, 'NETWORK', 'Network request failed')
  } finally {
    clearTimeout(timer)
  }

  const body = parseJson(text)
  if (!response.ok || body === undefined) throw toApiError(response.status, body)
  return body as T
}
