interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
  API_ORIGIN?: string
  PROXY_CLIENT_IP_SECRET?: string
}

const API_PATH_RE = /^\/(auth|chat|health)(\/|$)/

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (!API_PATH_RE.test(url.pathname)) {
      return env.ASSETS.fetch(request)
    }

    const apiOrigin = env.API_ORIGIN?.trim().replace(/\/+$/, '')
    if (!apiOrigin) {
      return Response.json(
        { error: { code: 'SERVICE_UNAVAILABLE', message: 'API_ORIGIN is not configured on this Worker.' } },
        { status: 503 },
      )
    }

    const targetUrl = `${apiOrigin}${url.pathname}${url.search}`
    const headers = new Headers(request.headers)
    headers.delete('host')
    headers.delete('x-real-client-ip')
    headers.delete('x-proxy-secret')

    const clientIp = request.headers.get('cf-connecting-ip')?.trim()
    const proxySecret = env.PROXY_CLIENT_IP_SECRET?.trim()
    if (clientIp && proxySecret) {
      headers.set('x-real-client-ip', clientIp)
      headers.set('x-proxy-secret', proxySecret)
    }

    try {
      const upstream = await fetch(targetUrl, {
        method: request.method,
        headers,
        body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
        redirect: 'manual',
      })

      return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers: upstream.headers,
      })
    } catch {
      return Response.json(
        { error: { code: 'SERVICE_UNAVAILABLE', message: 'Unable to reach the backend server.' } },
        { status: 502 },
      )
    }
  },
}
