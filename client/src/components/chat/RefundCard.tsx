import { useState } from 'react'
import type { ChatSession } from '../../hooks/useChat'
import { useTicket } from '../../hooks/useTicket'
import { findOrderNumber } from '../../utils/chatMessage'

const primary =
  'min-h-11 rounded-full bg-surface-ink px-5 font-semibold text-white enabled:cursor-pointer disabled:opacity-60'
const field =
  'w-full rounded-2xl border border-slate-300 bg-white px-3 py-2 text-[16px] text-surface-ink focus-visible:ring-2 focus-visible:ring-action disabled:opacity-60'

interface Props {
  conversationId?: string
  messageId: string
  /** Set when a ticket for this card is already saved. */
  ticketId?: string
  session: ChatSession
  email: string
  /** The customer's recent messages, newest first; they can supply the order number. */
  question: string
}

export default function RefundCard({ conversationId, messageId, ticketId, session, email, question }: Props) {
  const { state, submit } = useTicket(session)
  const [orderNumber, setOrderNumber] = useState(() => findOrderNumber(question))
  const [description, setDescription] = useState('')
  const sending = state.status === 'sending'
  const savedId = state.status === 'saved' ? state.id : ticketId
  const complete = orderNumber.trim().length >= 3 && description.trim() !== ''

  const card = 'w-full max-w-md self-start rounded-3xl bg-white p-4 text-sm text-surface-ink [overflow-wrap:anywhere]'

  if (savedId) {
    return (
      <div className={card} role="status">
        <p className="font-semibold">Ticket created: {savedId}</p>
        {state.status === 'saved' && !state.created && (
          <p>This request was already saved. Later edits were not.</p>
        )}
        <p className="text-muted">
          Saved in this demo for your records.
        </p>
      </div>
    )
  }

  return (
    <form
      className={`${card} flex flex-col gap-3`}
      onSubmit={(event) => {
        event.preventDefault()
        if (conversationId && complete) void submit({ conversationId, messageId, orderNumber, description })
      }}
    >
      <p className="[overflow-wrap:anywhere]">
        <span className="font-semibold">Account:</span> {email}
      </p>
      <label className="flex flex-col gap-1 font-semibold">
        Order number
        <input
          className={field}
          value={orderNumber}
          maxLength={40}
          required
          autoComplete="off"
          disabled={sending}
          onChange={(event) => setOrderNumber(event.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1 font-semibold">
        What happened?
        <textarea
          className={`${field} font-normal`}
          rows={3}
          value={description}
          maxLength={500}
          required
          disabled={sending}
          onChange={(event) => setDescription(event.target.value)}
        />
      </label>
      <p className="text-xs text-muted">
        This demo saves your request without notifying support. Keep payment details and passwords out of the form.
      </p>
      {state.status === 'failed' && (
        <p role="alert" className="rounded-2xl bg-error-surface px-3 py-2 text-error">{state.error}</p>
      )}
      <button type="submit" className={primary} disabled={sending || !complete || !conversationId}>
        {sending ? 'Saving ticket…' : state.status === 'failed' ? 'Retry' : 'Save ticket'}
      </button>
    </form>
  )
}
