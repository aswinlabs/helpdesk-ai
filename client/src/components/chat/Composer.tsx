import { useLayoutEffect, useState, type RefObject } from 'react'
import { MAX_MESSAGE_CHARS, prepareMessage } from '../../utils/chatMessage'
import { PillButton, PillTextarea, Skeleton } from '../ui'
import Disclaimer from './Disclaimer'

const MAX_HEIGHT_PX = 160

interface Props {
  inputRef: RefObject<HTMLTextAreaElement | null>
  initialDraft: string
  focusOnMount: boolean
  sending: boolean
  reviewFailed: boolean
  disabled: boolean
  onDraftChange: (value: string) => void
  onSubmit: (text: string) => boolean
}

export default function Composer({
  inputRef,
  initialDraft,
  focusOnMount,
  sending,
  reviewFailed,
  disabled,
  onDraftChange,
  onSubmit,
}: Props) {
  const [draft, setDraft] = useState(initialDraft)
  const length = draft.trim().length
  const canSend = !disabled && !sending && !reviewFailed && prepareMessage(draft).ok

  function changeDraft(value: string) {
    setDraft(value)
    onDraftChange(value)
  }

  function submit() {
    if (canSend && onSubmit(draft)) {
      changeDraft('')
      inputRef.current?.focus()
    }
  }

  useLayoutEffect(() => {
    if (focusOnMount) inputRef.current?.focus()
  }, [focusOnMount, inputRef])

  useLayoutEffect(() => {
    const element = inputRef.current
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${Math.min(element.scrollHeight, MAX_HEIGHT_PX)}px`
  }, [draft, inputRef])

  return (
    <div className="mx-auto w-full max-w-[700px] shrink-0 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <label htmlFor="chat-message" className="sr-only">
          Message
        </label>
        <PillTextarea
          ref={inputRef}
          id="chat-message"
          rows={1}
          value={draft}
          readOnly={sending}
          disabled={disabled}
          enterKeyHint="send"
          placeholder="Ask a question"
          onChange={(event) => changeDraft(event.target.value)}
          onKeyDown={(event) => {
            // Enter also confirms input-method text; 229 covers Safari.
            const composing = event.nativeEvent.isComposing || event.keyCode === 229
            if (event.key !== 'Enter' || event.shiftKey || composing) return
            event.preventDefault()
            submit()
          }}
          endAdornment={
            <PillButton type="submit" icon aria-label="Send message" disabled={!canSend}>
            <svg
              aria-hidden="true"
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 19V5m-6 6 6-6 6 6" />
            </svg>
            </PillButton>
          }
        />
      </form>
      {length > MAX_MESSAGE_CHARS - 200 && (
        <p className="mt-1 text-right text-xs text-surface-ink">{length} / {MAX_MESSAGE_CHARS}</p>
      )}
      <Disclaimer />
    </div>
  )
}

export function ComposerSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[700px] shrink-0 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="relative">
        <Skeleton className="h-[3.625rem] rounded-[1.75rem]" />
        <Skeleton className="absolute right-[0.4375rem] bottom-[0.4375rem] size-11 rounded-full" />
      </div>
      <Disclaimer />
    </div>
  )
}
