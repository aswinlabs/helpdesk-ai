import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChatMessage } from '../../api'
import { useChat, type ChatSession, type PendingMessage } from '../../hooks/useChat'
import { useSlowRequest } from '../../hooks/useSlowRequest'
import { mergeMessages } from '../../utils/chatMessage'
import { ErrorBanner, PillButton } from '../ui'
import { ConversationSkeleton } from './ChatSkeletons'
import Composer from './Composer'
import EmptyChat from './EmptyChat'
import MessageList from './MessageList'

interface ChatThreadProps extends ChatSession {
  conversationId?: string
  email: string
  initialDraft: string
  pending: PendingMessage | null
  replies: ChatMessage[]
  focusOnOpen: boolean
  onDraftChange: (text: string) => void
  onSubmit: (text: string, category?: string) => boolean
  onRetry: () => void
  onNewChat: () => void
}

/** One conversation. Its parent gives it a new key to show a different one. */
export default function ChatThread({
  conversationId, email, initialDraft, pending, replies, focusOnOpen,
  onDraftChange, onSubmit, onRetry, onNewChat, ...session
}: ChatThreadProps) {
  const chat = useChat(conversationId, session)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const [edit, setEdit] = useState<{ version: number; requestId?: string; text: string }>()
  const { load } = chat
  const messages = useMemo(() => mergeMessages(chat.messages, replies), [chat.messages, replies])
  const sending = pending?.status === 'sending'
  const slow = useSlowRequest(sending)
  const shownPending = pending && !messages.some((message) => message.requestId === pending.requestId)
    ? pending : null
  const editingFailed = shownPending?.status === 'failed' && edit?.requestId === shownPending.requestId
  const shouldFocus = useRef(focusOnOpen)

  // Remounting the composer is how its text is replaced. Nothing is sent.
  function fillComposer(text: string, requestId?: string) {
    onDraftChange(text)
    setEdit((previous) => ({ version: (previous?.version ?? 0) + 1, requestId, text }))
  }

  useEffect(() => {
    if (!shouldFocus.current || load.status !== 'ready') return
    shouldFocus.current = false
    inputRef.current?.focus()
  }, [load.status])

  return (
    <>
      <MessageList
        conversationId={conversationId}
        session={session}
        email={email}
        messages={messages}
        pending={shownPending}
        slow={slow}
        onRetry={editingFailed ? undefined : () => {
          onRetry()
          inputRef.current?.focus()
        }}
        onEdit={editingFailed ? undefined : () => {
          if (shownPending?.status !== 'failed') return
          const draft = inputRef.current?.value
          const text = draft && draft !== shownPending.message
            ? `${draft}\n\n${shownPending.message}` : shownPending.message
          fillComposer(text, shownPending.requestId)
        }}
        onCategory={(category) => {
          onSubmit(`Show me ${category}`, category)
          inputRef.current?.focus()
        }}
        onAskProduct={({ name, sku }) => {
          const question = `Tell me about the ${name} (${sku}).`
          const draft = inputRef.current?.value
          fillComposer(draft ? `${draft}\n${question}` : question, edit?.requestId)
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
            <>
              <p role="status" className="sr-only">Loading conversation…</p>
              <ConversationSkeleton />
            </>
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
        key={edit?.version ?? 0}
        inputRef={inputRef}
        initialDraft={edit?.text ?? initialDraft}
        focusOnMount={edit !== undefined}
        sending={sending}
        reviewFailed={shownPending?.status === 'failed' && !editingFailed}
        disabled={load.status !== 'ready'}
        onDraftChange={onDraftChange}
        onSubmit={(text) => {
          if (!onSubmit(text)) return false
          if (edit) setEdit({ ...edit, requestId: undefined })
          return true
        }}
      />
    </>
  )
}
