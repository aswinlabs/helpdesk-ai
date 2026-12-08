import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import type { ChatMessage } from '../../api'
import type { PendingMessage } from '../../hooks/useChat'
import { PillButton } from '../ui'

const NEAR_BOTTOM_PX = 80

const fadeIn =
  'motion-safe:transition-[opacity,translate] motion-safe:duration-300 motion-safe:ease-out motion-safe:starting:translate-y-1 motion-safe:starting:opacity-0'

function Bubble({ role, children }: { role: ChatMessage['role']; children: string }) {
  const look =
    role === 'user'
      ? 'self-end bg-surface-ink/40 text-white'
      : 'self-start bg-white text-surface-ink'
  return (
    <div
      className={`max-w-[85%] rounded-3xl px-5 py-3 text-[0.9375rem] leading-[1.5] whitespace-pre-wrap [overflow-wrap:anywhere] ${look} ${fadeIn}`}
    >
      <span className="sr-only">{role === 'user' ? 'You: ' : 'Assistant: '}</span>
      {children}
    </div>
  )
}

interface Props {
  messages: ChatMessage[]
  pending: PendingMessage | null
  slow: boolean
  onRetry?: () => void
  onEdit?: () => void
  /** Shown while there are no messages. */
  empty: ReactNode
}

export default function MessageList({ messages, pending, slow, onRetry, onEdit, empty }: Props) {
  const scroller = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)
  const lastSend = useRef<PendingMessage | null>(null)
  const isEmpty = messages.length === 0 && !pending

  // Follow new content, unless the reader has scrolled up. Sending always scrolls down.
  useLayoutEffect(() => {
    const element = scroller.current
    if (!element) return
    const startedSend = pending?.status === 'sending' && lastSend.current !== pending
    lastSend.current = pending
    if (atBottom.current || startedSend) {
      atBottom.current = true
      element.scrollTop = element.scrollHeight
    }
  }, [messages, pending, slow])

  // A phone keyboard or rotation resizes the list; stay on the latest message.
  useEffect(() => {
    const element = scroller.current
    if (!element) return
    const observer = new ResizeObserver(() => {
      if (atBottom.current) element.scrollTop = element.scrollHeight
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={scroller}
      // relative keeps the hidden "You:" labels from stretching the page.
      className="relative min-h-0 flex-1 overflow-y-auto"
      onScroll={(event) => {
        const { scrollHeight, scrollTop, clientHeight } = event.currentTarget
        atBottom.current = scrollHeight - scrollTop - clientHeight < NEAR_BOTTOM_PX
      }}
    >
      <div className="mx-auto flex min-h-full w-full max-w-[700px] flex-col justify-end px-4 py-4">
        {isEmpty && empty}
        <div role="log" aria-label="Conversation" className="flex flex-col gap-3">
          {messages.map((message) => (
            <Bubble key={message.id} role={message.role}>
              {message.content}
            </Bubble>
          ))}
          {pending && <Bubble role="user">{pending.message}</Bubble>}
        </div>

        {pending?.status === 'failed' && (
          <div
            className="mt-2 flex flex-wrap items-center justify-end gap-x-3 self-end rounded-3xl bg-error-dark-surface/80 px-4 py-1 text-sm text-error-dark"
          >
            <span role="alert">{pending.error}</span>
            {pending.retry && onRetry && <PillButton variant="text-light" onClick={onRetry}>Retry</PillButton>}
            {onEdit && <PillButton variant="text-light" onClick={onEdit}>Edit message</PillButton>}
          </div>
        )}

        {/* Always mounted so screen readers announce the status when it appears. */}
        <div
          role="status"
          className="mt-6 flex items-center gap-2.5 self-start rounded-full border border-white/25 bg-surface-ink/30 px-5 py-3 text-[15px] text-white empty:sr-only motion-safe:transition-[opacity,translate] motion-safe:duration-200 motion-safe:ease-[cubic-bezier(0.23,1,0.32,1)] motion-safe:starting:translate-y-1 motion-safe:starting:opacity-0"
        >
          {pending?.status === 'sending' && (
            <>
              <span aria-hidden="true" className="inline-flex items-center gap-1">
                {[0, 150, 300].map((delayMs) => (
                  <span
                    key={delayMs}
                    style={{ animationDelay: `${delayMs}ms` }}
                    className="h-1.5 w-1.5 rounded-full bg-current opacity-70 motion-safe:animate-[typing-dot_1.2s_ease-in-out_infinite]"
                  />
                ))}
              </span>
              <span>{slow ? 'This is taking longer than usual…' : 'Finding your answer…'}</span>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
