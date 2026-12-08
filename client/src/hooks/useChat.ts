import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { getConversation, sendMessage, type ChatMessage, type SendMessageInput } from '../api'
import { ApiError } from '../api/http'
import { createRequestId, mergeMessages, prepareMessage } from '../utils/chatMessage'
import { describeError, isRetryable } from '../utils/errors'

export interface ChatSession {
  verifySession: (refresh?: boolean) => Promise<boolean>
  isSessionCurrent: () => boolean
  onSessionExpired: () => void
}

export type PendingMessage = SendMessageInput &
  ({ status: 'sending' } | { status: 'failed'; error: string; retry: boolean })

interface ThreadSends {
  replies: ChatMessage[]
  pending: PendingMessage | null
}

interface SendOptions extends ChatSession {
  onSaved: () => void
  onCreated: (thread: string, conversationId: string) => void
}

const emptySends: ThreadSends = { replies: [], pending: null }

export function useChatSends({ verifySession, isSessionCurrent, onSessionExpired, onSaved, onCreated }: SendOptions) {
  const [threads, setThreads] = useState(() => new Map<string, ThreadSends>())
  const busyThreads = useRef(new Set<string>())
  const mounted = useRef(true)
  const verify = useEffectEvent(verifySession)
  const isCurrent = useEffectEvent(isSessionCurrent)
  const expire = useEffectEvent(onSessionExpired)
  const handleSaved = useEffectEvent(onSaved)
  const handleCreated = useEffectEvent(onCreated)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  function send(thread: string, input: SendMessageInput) {
    if (busyThreads.current.has(thread) || !isCurrent()) return false
    busyThreads.current.add(thread)
    setThreads((previous) => new Map(previous).set(thread, {
      ...(previous.get(thread) ?? emptySends),
      pending: { ...input, status: 'sending' },
    }))

    async function deliver() {
      let posted = false
      try {
        if (!await verify() || !mounted.current || !isCurrent()) return
        posted = true
        const reply = await sendMessage(input)
        if (!mounted.current || !isCurrent() || !await verify(true) || !mounted.current || !isCurrent()) return

        const createdId = reply.conversationId.toLowerCase()
        setThreads((previous) => {
          const current = previous.get(thread) ?? emptySends
          const saved: ThreadSends = {
            replies: mergeMessages(current.replies, reply.messages),
            pending: null,
          }
          const next = new Map(previous).set(thread, saved)
          if (!input.conversationId) next.set(createdId, saved)
          return next
        })
        handleSaved()
        if (!input.conversationId) handleCreated(thread, createdId)
      } catch (err) {
        if (!mounted.current || !isCurrent()) return
        if (err instanceof ApiError && err.status === 401) {
          expire()
          return
        }

        const retry = !posted || isRetryable(err) ||
          (err instanceof ApiError && err.code === 'UNKNOWN' && err.status >= 200 && err.status < 300)
        const mayUseQuota = input.category === undefined && posted && retry &&
          (!(err instanceof ApiError) || err.code !== 'BUSY')
        const message = describeError(err) ?? 'Please sign in again.'
        const error = mayUseQuota ? `${message} Retrying may use another message allowance.` : message
        setThreads((previous) => new Map(previous).set(thread, {
          ...(previous.get(thread) ?? emptySends),
          pending: { ...input, status: 'failed', error, retry },
        }))
      } finally {
        busyThreads.current.delete(thread)
      }
    }

    void deliver()
    return true
  }

  return {
    forThread: (thread: string) => threads.get(thread) ?? emptySends,
    submit: (thread: string, conversationId: string | undefined, text: string, category?: string) => {
      const prepared = prepareMessage(text)
      if (!prepared.ok) return false
      const pending = threads.get(thread)?.pending
      if (pending?.status === 'failed' && pending.retry && pending.message === prepared.text &&
        pending.category === category) {
        const { requestId, conversationId, message } = pending
        return send(thread, { requestId, conversationId, message, category })
      }
      return send(thread, {
        message: prepared.text,
        requestId: createRequestId(),
        conversationId,
        category,
      })
    },
    retry: (thread: string, pending: PendingMessage) => {
      if (pending.status !== 'failed' || !pending.retry) return
      const { requestId, conversationId, message, category } = pending
      send(thread, { requestId, conversationId, message, category })
    },
  }
}

type Load = { status: 'loading' } | { status: 'ready' } |
  { status: 'failed'; error: string; retry: boolean }

export function useChat(conversationId: string | undefined, session: ChatSession) {
  // The first reply adds an ID to the URL without replacing this thread.
  const [openedId] = useState(conversationId)
  const [load, setLoad] = useState<Load>(openedId ? { status: 'loading' } : { status: 'ready' })
  const [attempt, setAttempt] = useState(0)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const verify = useEffectEvent(session.verifySession)
  const isCurrent = useEffectEvent(session.isSessionCurrent)
  const expire = useEffectEvent(session.onSessionExpired)

  useEffect(() => {
    if (!openedId) return
    const controller = new AbortController()
    const { signal } = controller

    async function loadConversation(id: string) {
      try {
        if (!await verify() || signal.aborted || !isCurrent()) return
        const conversation = await getConversation(id, { signal })
        if (signal.aborted || !isCurrent() || !await verify(true) || signal.aborted || !isCurrent()) return
        setMessages(conversation.messages)
        setLoad({ status: 'ready' })
      } catch (err) {
        if (signal.aborted || !isCurrent()) return
        if (err instanceof ApiError && err.status === 401) expire()
        else setLoad({
          status: 'failed',
          error: describeError(err) ?? 'Please sign in again.',
          retry: isRetryable(err),
        })
      }
    }

    void loadConversation(openedId)
    return () => controller.abort()
  }, [openedId, attempt])

  return {
    load,
    messages,
    onReload: () => {
      setLoad({ status: 'loading' })
      setAttempt((n) => n + 1)
    },
  }
}
