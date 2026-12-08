import { ApiError, request } from './http'

export interface AuthUser {
  id: string
  email: string
  createdAt: string
}

interface Credentials {
  email: string
  password: string
}

function readAuthResponse(body: unknown) {
  const user = (body as { user?: Partial<AuthUser> } | null)?.user
  if (typeof user?.id !== 'string' || typeof user.email !== 'string' || typeof user.createdAt !== 'string') {
    throw new ApiError(200, 'UNKNOWN', 'Unexpected auth response')
  }
  return { user: { id: user.id, email: user.email, createdAt: user.createdAt } }
}

export function me(init?: { signal?: AbortSignal }) {
  return request<unknown>('/auth/me', init).then(readAuthResponse)
}

export function login(body: Credentials) {
  return request<unknown>('/auth/login', { method: 'POST', body }).then(readAuthResponse)
}

export function signup(body: Credentials) {
  return request<unknown>('/auth/signup', { method: 'POST', body }).then(readAuthResponse)
}

export function logout() {
  return request<{ ok: true }>('/auth/logout', { method: 'POST' })
}
