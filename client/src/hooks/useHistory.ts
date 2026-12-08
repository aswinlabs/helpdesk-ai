import { useEffect, useEffectEvent, useState } from 'react'
import { listConversations, type ConversationSummary } from '../api'
import { ApiError } from '../api/http'
import { describeError, isRetryable } from '../utils/errors'
import type { ChatSession } from './useChat'

export function useHistory(session: ChatSession) {
  const [conversations, setConversations] = useState<ConversationSummary[] | null>(null)
  const [error, setError] = useState<{ message: string; retry: boolean } | null>(null)
  const [version, setVersion] = useState(0)
  const verify = useEffectEvent(session.verifySession)
  const isCurrent = useEffectEvent(session.isSessionCurrent)
  const expire = useEffectEvent(session.onSessionExpired)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller

    async function loadHistory() {
      try {
        if (!await verify() || signal.aborted || !isCurrent()) return
        const list = await listConversations({ signal })
        if (signal.aborted || !isCurrent() || !await verify(true) || signal.aborted || !isCurrent()) return
        setConversations(list)
        setError(null)
      } catch (err) {
        if (signal.aborted || !isCurrent()) return
        if (err instanceof ApiError && err.status === 401) expire()
        else setError({
          message: describeError(err) ?? 'Please sign in again.',
          retry: isRetryable(err),
        })
      }
    }

    void loadHistory()
    return () => controller.abort()
  }, [version])

  return {
    conversations,
    error,
    refresh: () => setVersion((n) => n + 1),
  }
}
