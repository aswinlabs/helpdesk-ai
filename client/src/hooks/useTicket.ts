import { useRef, useState } from 'react'
import { createTicket, type TicketInput } from '../api'
import { ApiError } from '../api/http'
import { describeError } from '../utils/errors'
import type { ChatSession } from './useChat'

type State =
  | { status: 'idle' }
  | { status: 'sending' }
  | { status: 'failed'; error: string }
  | { status: 'saved'; id: string; created: boolean }

export function useTicket(session: ChatSession) {
  const [state, setState] = useState<State>({ status: 'idle' })
  const busy = useRef(false)

  /** Safe to repeat: the server keeps one ticket per refund card. */
  async function submit(input: TicketInput) {
    if (busy.current || !session.isSessionCurrent()) return
    busy.current = true
    setState({ status: 'sending' })
    try {
      if (!await session.verifySession() || !session.isSessionCurrent()) {
        setState({ status: 'idle' })
        return
      }
      const { ticket, created } = await createTicket(input)
      if (session.isSessionCurrent()) setState({ status: 'saved', id: ticket.id, created })
    } catch (err) {
      if (!session.isSessionCurrent()) return
      if (err instanceof ApiError && err.status === 401) session.onSessionExpired()
      else setState({ status: 'failed', error: describeError(err) ?? 'Please sign in again.' })
    } finally {
      busy.current = false
    }
  }

  return { state, submit }
}
