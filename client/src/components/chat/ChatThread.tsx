import { useEffect, useMemo, useRef } from 'react'
import type { ChatMessage } from '../../api'
import { useChat, type ChatSession, type PendingMessage } from '../../hooks/useChat'
import { useSlowRequest } from '../../hooks/useSlowRequest'
import { mergeMessages } from '../../utils/chatMessage'
import { ErrorBanner, PillButton } from '../ui'
import Composer from './Composer'
import EmptyChat from './EmptyChat'
import MessageList from './MessageList'

interface ChatThreadProps extends ChatSession {
  conversationId?: string
  initialDraft: string
  pending: PendingMessage | null
  replies: ChatMessage[]
  focusOnOpen: boolean
  onDraftChange: (text: string) => void
  onSubmit: (text: string) => boolean
  onRetry: () => void
  onNewChat: () => void
}

/** One conversation. Its parent gives it a new key to show a different one. */
export default function ChatThread({
  conversationId, initialDraft, pending, replies, focusOnOpen,
  onDraftChange, onSubmit, onRetry, onNewChat, ...session
}: ChatThreadProps) {
  const chat = useChat(conversationId, session)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const { load } = chat
  const messages = useMemo(() => mergeMessages(chat.messages, replies), [chat.messages, replies])
  const sending = pending?.status === 'sending'
  const slow = useSlowRequest(sending)
  const shownPending = pending && !messages.some((message) => message.requestId === pending.requestId)
    ? pending : null
  const shouldFocus = useRef(focusOnOpen)

  useEffect(() => {
    if (!shouldFocus.current || load.status !== 'ready') return
    shouldFocus.current = false
    inputRef.current?.focus()
  }, [load.status])

  return (
    <>
      <MessageList
        messages={messages}
        pending={shownPending}
        slow={slow}
        onRetry={() => {
          onRetry()
          inputRef.current?.focus()
        }}
        empty={
          load.status === 'ready' ? (
            <EmptyChat
              onAsk={(question) => {
                onSubmit(question)
                inputRef.current?.focus()
              }}
            />
          ) : load.status === 'loading' ? (
            <p role="status" className="m-auto text-sm text-slate-200">
              Loading conversation…
            </p>
          ) : (
            <div className="my-auto flex flex-col items-center gap-3">
              <ErrorBanner
                message={load.error}
                onRetry={load.retry ? chat.onReload : undefined}
              />
              <PillButton onClick={onNewChat}>New chat</PillButton>
            </div>
          )
        }
      />

      <Composer
        inputRef={inputRef}
        initialDraft={initialDraft}
        sending={sending}
        disabled={load.status !== 'ready'}
        onDraftChange={onDraftChange}
        onSubmit={onSubmit}
      />
    </>
  )
}
