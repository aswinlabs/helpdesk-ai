import { ApiError, request } from './http'

export interface Health {
  status: string
  aiConfigured: boolean
  db: string
}

function isHealth(value: unknown): value is Health {
  const health = value as Partial<Health> | null
  return (
    typeof health?.status === 'string' &&
    typeof health.aiConfigured === 'boolean' &&
    typeof health.db === 'string'
  )
}

export async function health(init?: { signal?: AbortSignal }): Promise<Health> {
  const body = await request<unknown>('/health', init)
  if (!isHealth(body)) throw new ApiError(200, 'UNKNOWN', 'Unexpected health response')
  return body
}
