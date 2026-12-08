import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { ChatMessage } from '../api'
import { createRequestId, MAX_MESSAGE_CHARS, mergeMessages, prepareMessage } from './chatMessage'

describe('prepareMessage', () => {
  it('trims and removes control characters but keeps new lines and tabs', () => {
    expect(prepareMessage('  a\u0000b\u007F\n\tc  ')).toEqual({ ok: true, text: 'ab\n\tc' })
  })

  it('rejects text that is empty after cleaning', () => {
    expect(prepareMessage(' \u0001\n ')).toEqual({ ok: false, reason: 'empty' })
  })

  it('applies the limit after trimming', () => {
    const full = 'a'.repeat(MAX_MESSAGE_CHARS)
    expect(prepareMessage(` ${full} `)).toEqual({ ok: true, text: full })
    expect(prepareMessage(`${full}a`)).toEqual({ ok: false, reason: 'too-long' })
  })

  it('replaces unpaired surrogates and keeps emoji', () => {
    expect(prepareMessage('\uD800x😀')).toEqual({ ok: true, text: '�x😀' })
  })
})

describe('createRequestId', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('returns a version 4 UUID', () => {
    expect(z.uuidv4().safeParse(createRequestId()).success).toBe(true)
  })

  it('works without crypto.randomUUID', () => {
    const real = globalThis.crypto
    vi.stubGlobal('crypto', { getRandomValues: real.getRandomValues.bind(real) })
    const ids = Array.from({ length: 50 }, createRequestId)
    expect(ids.every((id) => z.uuidv4().safeParse(id).success)).toBe(true)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('mergeMessages', () => {
  it('keeps a reopened thread’s loaded messages and appends its newly saved reply once', () => {
    const first: ChatMessage = { id: '1', role: 'user', content: 'Hello', createdAt: 'now' }
    const reply: ChatMessage = { id: '2', role: 'assistant', content: 'Hi', createdAt: 'now' }
    expect(mergeMessages([first], [first, reply])).toEqual([first, reply])
    expect(mergeMessages([first, reply], [first, reply])).toEqual([first, reply])
  })
})
