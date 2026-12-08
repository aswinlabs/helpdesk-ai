// Long enough for a cold start on a free-tier host.
const DEFAULT_TIMEOUT_MS = 60_000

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

interface RequestOptions {
  method?: string
  body?: unknown
  signal?: AbortSignal
  timeoutMs?: number
}

/** A caller abort rejects with the signal's own reason, never with an ApiError. */
export async function request<T>(path: string, init: RequestOptions = {}): Promise<T> {
  const body = init.body === undefined ? undefined : JSON.stringify(init.body)
  // One controller for both the timeout and the caller: AbortSignal.any is missing before Safari 17.4.
  const controller = new AbortController()
  const forwardAbort = () => controller.abort()
  if (init.signal?.aborted) forwardAbort()
  else init.signal?.addEventListener('abort', forwardAbort)
  const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? DEFAULT_TIMEOUT_MS)

  let response: Response
  let text: string
  try {
    response = await fetch(path, {
      method: init.method ?? 'GET',
      credentials: 'include',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body,
      signal: controller.signal,
    })
    text = await response.text()
  } catch {
    init.signal?.throwIfAborted()
    if (controller.signal.aborted) throw new ApiError(0, 'TIMEOUT', 'Request timed out')
    throw new ApiError(0, 'NETWORK', 'Network request failed')
  } finally {
    clearTimeout(timer)
    init.signal?.removeEventListener('abort', forwardAbort)
  }

  const data = parseJson(text)
  if (!response.ok || data === undefined) throw toApiError(response.status, data)
  return data as T
}
