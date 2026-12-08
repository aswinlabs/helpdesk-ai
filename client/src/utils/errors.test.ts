import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/http'
import { describeError, isRetryable } from './errors'

const error = (status: number, code: string) => new ApiError(status, code, 'server text')

describe('chat errors', () => {
  it('treats an invalid ID like a missing conversation', () => {
    expect(describeError(error(400, 'INVALID_ID'))).toBe(describeError(error(404, 'NOT_FOUND')))
  })

  it.each([
    [429, 'BUSY'],
    [502, 'AI_PROVIDER_ERROR'],
    [504, 'AI_TIMEOUT'],
    [0, 'NETWORK'],
    [0, 'TIMEOUT'],
  ])('offers retry for %i %s', (status, code) => {
    expect(isRetryable(error(status, code))).toBe(true)
  })

  it.each([
    [429, 'DAILY_LIMIT'],
    [409, 'CONVERSATION_FULL'],
    [409, 'REQUEST_CONFLICT'],
    [503, 'AI_NOT_CONFIGURED'],
    [401, 'UNAUTHORIZED'],
  ])('does not offer retry for %i %s', (status, code) => {
    expect(isRetryable(error(status, code))).toBe(false)
  })
})
