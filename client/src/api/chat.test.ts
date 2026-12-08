import { afterEach, describe, expect, it, vi } from 'vitest'
import { getConversation, listConversations, sendMessage } from '.'

const message = { id: 'm1', role: 'user', content: 'Hi', requestId: 'r1', createdAt: '2026-01-01' }
const reply = { id: 'm2', role: 'assistant', content: 'Hello', createdAt: '2026-01-01' }
const summary = { id: 'c1', title: 'Hi', updatedAt: '2026-01-01' }

function respond(body: unknown, status = 200) {
  const fetch = vi.fn(async () => new Response(JSON.stringify(body), { status }))
  vi.stubGlobal('fetch', fetch)
  return fetch
}

afterEach(() => vi.unstubAllGlobals())

describe('chat API', () => {
  it('sends a message and reads the saved pair', async () => {
    const body = { message: 'Hi', requestId: 'r1', conversationId: 'c1' }
    const fetch = respond({ conversationId: 'c1', title: 'Hi', messages: [message, reply] })

    await expect(sendMessage(body)).resolves.toEqual({
      conversationId: 'c1',
      title: 'Hi',
      messages: [message, reply],
    })
    expect(fetch).toHaveBeenCalledWith(
      '/chat/send',
      expect.objectContaining({ method: 'POST', body: JSON.stringify(body) }),
    )
  })

  it('reads the conversation list', async () => {
    respond({ conversations: [summary] })
    await expect(listConversations()).resolves.toEqual([summary])
  })

  it('reads one conversation and encodes the ID', async () => {
    const fetch = respond({ conversation: { ...summary, messages: [message, reply] } })
    await expect(getConversation('a/b')).resolves.toEqual({ ...summary, messages: [message, reply] })
    expect(fetch).toHaveBeenCalledWith('/chat/history/a%2Fb', expect.anything())
  })

  it.each([
    null,
    [],
    {},
    { conversations: {} },
    { conversations: [null] },
    { conversations: [{ ...summary, title: 1 }] },
  ])('rejects the unexpected list %j', async (body) => {
    respond(body)
    await expect(listConversations()).rejects.toMatchObject({ code: 'UNKNOWN' })
  })

  it('rejects a message with an unknown role', async () => {
    respond({ conversationId: 'c1', title: 'Hi', messages: [{ ...message, role: 'system' }] })
    await expect(sendMessage({ message: 'Hi', requestId: 'r1' })).rejects.toMatchObject({
      code: 'UNKNOWN',
    })
  })

  it('reads product cards and drops cards it cannot read', async () => {
    const ui = { type: 'categories', title: 'Pick one', categories: ['Bags'] }
    respond({ conversationId: 'c1', title: 'Hi', messages: [
      { ...reply, ui },
      { ...reply, ui: { type: 'something-new' } },
      { ...reply, ui: { type: 'products', title: 'Bags', category: 'Bags', products: [{ sku: 1 }] } },
      { ...reply, ui: { type: 'categories', title: 'Pick one', categories: [] } },
    ] })

    const { messages } = await sendMessage({ message: 'Hi', requestId: 'r1' })
    expect(messages).toEqual([{ ...reply, ui }, reply, reply, reply])
  })

  it('passes on the server error code', async () => {
    respond({ error: { code: 'DAILY_LIMIT', message: 'Limit' } }, 429)
    await expect(sendMessage({ message: 'Hi', requestId: 'r1' })).rejects.toMatchObject({
      status: 429,
      code: 'DAILY_LIMIT',
    })
  })
})
