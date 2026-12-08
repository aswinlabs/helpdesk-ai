import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, request } from './http'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('http request', () => {
  it('throws TIMEOUT ApiError when request exceeds timeoutMs', async () => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(new DOMException('Aborted', 'AbortError'))
            })
          }),
      ),
    )

    const pending = request('/chat/history', { timeoutMs: 100 })
    const assertion = expect(pending).rejects.toMatchObject({
      status: 0,
      code: 'TIMEOUT',
    })
    await vi.advanceTimersByTimeAsync(100)
    await assertion
  })

  it('rejects with caller abort reason rather than ApiError when caller aborts', async () => {
    const caller = new AbortController()
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(new DOMException('Aborted', 'AbortError'))
            })
          }),
      ),
    )

    const pending = request('/chat/history', { signal: caller.signal })
    caller.abort(new Error('navigation-cancelled'))
    await expect(pending).rejects.toThrow('navigation-cancelled')
  })

  it('throws NETWORK ApiError when fetch rejects without abort', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )

    await expect(request('/auth/me')).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK',
    })
  })

  it('maps non-JSON error responses (e.g. 502 HTML) to UNKNOWN ApiError with status', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>502 Bad Gateway</html>', { status: 502 })),
    )

    await expect(request('/chat/send', { method: 'POST', body: {} })).rejects.toEqual(
      new ApiError(502, 'UNKNOWN', 'Unexpected response (502)'),
    )
  })

  it('rejects non-JSON 200 responses (e.g. SPA HTML fallback)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<!doctype html><html></html>', { status: 200 })),
    )

    await expect(request('/auth/me')).rejects.toMatchObject({
      status: 200,
      code: 'UNKNOWN',
    })
  })
})
