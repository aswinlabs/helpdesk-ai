import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/http'
import { describeError, formatDailyLimitReset, isRetryable } from './errors'

const error = (status: number, code: string) => new ApiError(status, code, 'server text')

describe('chat errors', () => {
  it('treats an invalid ID like a missing conversation', () => {
    expect(describeError(error(400, 'INVALID_ID'))).toBe(describeError(error(404, 'NOT_FOUND')))
  })

  it('distinguishes a request the user can shorten from an unreadable request', () => {
    expect(describeError(error(413, 'PAYLOAD_TOO_LARGE'))).toContain('Shorten your message')
    expect(describeError(error(400, 'INVALID_REQUEST'))).toContain('could not read')
    expect(isRetryable(error(413, 'PAYLOAD_TOO_LARGE'))).toBe(false)
  })

  it('describes a provider failure as a missing assistant reply', () => {
    expect(describeError(error(502, 'AI_PROVIDER_ERROR'))).toContain('assistant could not reply')
  })

  it('describes daily limit with 200 messages and a reset countdown', () => {
    expect(describeError(error(429, 'DAILY_LIMIT'))).toMatch(/200 messages.*Resets in \d+/)
    expect(formatDailyLimitReset(new Date('2026-12-08T21:45:00Z'))).toBe('2h 15m')
    expect(formatDailyLimitReset(new Date('2026-12-08T23:50:00Z'))).toBe('10m')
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
