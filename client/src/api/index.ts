import { ApiError, request } from './http'

export interface AuthUser {
  id: string
  email: string
  createdAt: string
}

export interface Product {
  sku: string
  name: string
  price: string
  colors: string[]
  detail: string
}

export type MessageUi =
  | { type: 'categories'; title: string; categories: string[] }
  | { type: 'products'; title: string; category: string; products: Product[] }
  | { type: 'refund_help'; ticketId?: string }

export interface TicketInput {
  conversationId: string
  messageId: string
  orderNumber: string
  description: string
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  /** Cards for an assistant reply; `content` is the text version. */
  ui?: MessageUi
  /** Present on user messages. */
  requestId?: string
  createdAt: string
}

export interface ConversationSummary {
  id: string
  title: string
  updatedAt: string
}

export interface Conversation extends ConversationSummary {
  messages: ChatMessage[]
}

export interface SendMessageInput {
  message: string
  /** Reuse the same one when retrying, so the message is not saved or counted twice. */
  requestId: string
  /** Omit to start a new conversation. */
  conversationId?: string
  /** A tapped product category. */
  category?: string
}

interface Credentials {
  email: string
  password: string
}

function readAuthResponse(body: unknown) {
  const user = (body as { user?: Partial<AuthUser> } | null)?.user
  if (typeof user?.id !== 'string' || typeof user.email !== 'string' || typeof user.createdAt !== 'string') {
    throw new ApiError(200, 'UNKNOWN', 'Unexpected auth response')
  }
  return { user: { id: user.id, email: user.email, createdAt: user.createdAt } }
}

export function me(init?: { signal?: AbortSignal }) {
  return request<unknown>('/auth/me', init).then(readAuthResponse)
}

export function login(body: Credentials) {
  return request<unknown>('/auth/login', { method: 'POST', body }).then(readAuthResponse)
}

export function signup(body: Credentials) {
  return request<unknown>('/auth/signup', { method: 'POST', body }).then(readAuthResponse)
}

export function logout() {
  return request<{ ok: true }>('/auth/logout', { method: 'POST' })
}

function unexpectedChatResponse() {
  return new ApiError(200, 'UNKNOWN', 'Unexpected chat response')
}

function readObject(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw unexpectedChatResponse()
  return value as Record<string, unknown>
}

function readString(value: unknown): string {
  if (typeof value !== 'string') throw unexpectedChatResponse()
  return value
}

function readList<T>(value: unknown, readItem: (item: unknown) => T): T[] {
  if (!Array.isArray(value)) throw unexpectedChatResponse()
  return value.map(readItem)
}

function readProduct(value: unknown): Product {
  const { sku, name, price, colors, detail } = readObject(value)
  return {
    sku: readString(sku),
    name: readString(name),
    price: readString(price),
    colors: readList(colors, readString),
    detail: readString(detail),
  }
}

/** Unknown or malformed cards are dropped, so the message still shows as text. */
function readUi(value: unknown): MessageUi | undefined {
  if (value === undefined) return
  try {
    const { type, title, category, categories, products, ticket } = readObject(value)
    if (type === 'refund_help') {
      return ticket === undefined ? { type } : { type, ticketId: readString(readObject(ticket).id) }
    }
    if (type === 'categories') {
      const choices = readList(categories, readString)
      if (choices.length) return { type, title: readString(title), categories: choices }
    }
    if (type === 'products') {
      const items = readList(products, readProduct)
      if (items.length) return { type, title: readString(title), category: readString(category), products: items }
    }
  } catch {
    return undefined
  }
}

function readMessage(value: unknown): ChatMessage {
  const { id, role, content, ui, requestId, createdAt } = readObject(value)
  if (role !== 'user' && role !== 'assistant') throw unexpectedChatResponse()
  const card = role === 'assistant' ? readUi(ui) : undefined
  return {
    id: readString(id),
    role,
    content: readString(content),
    ...(card ? { ui: card } : {}),
    ...(requestId === undefined ? {} : { requestId: readString(requestId) }),
    createdAt: readString(createdAt),
  }
}

function readSummary(value: unknown): ConversationSummary {
  const { id, title, updatedAt } = readObject(value)
  return { id: readString(id), title: readString(title), updatedAt: readString(updatedAt) }
}

// Longer than the server's 30 s wait for the AI.
const SEND_TIMEOUT_MS = 45_000
const HISTORY_TIMEOUT_MS = 15_000

export function sendMessage(body: SendMessageInput) {
  const init = { method: 'POST', body, timeoutMs: SEND_TIMEOUT_MS }
  return request<unknown>('/chat/send', init).then((response) => {
    const { conversationId, title, messages } = readObject(response)
    return {
      conversationId: readString(conversationId),
      title: readString(title),
      messages: readList(messages, readMessage),
    }
  })
}

export function listConversations(init?: { signal?: AbortSignal }) {
  const options = { ...init, timeoutMs: HISTORY_TIMEOUT_MS }
  return request<unknown>('/chat/history', options).then((response) =>
    readList(readObject(response).conversations, readSummary),
  )
}

export function getConversation(id: string, init?: { signal?: AbortSignal }) {
  const options = { ...init, timeoutMs: HISTORY_TIMEOUT_MS }
  return request<unknown>(`/chat/history/${encodeURIComponent(id)}`, options).then(
    (response): Conversation => {
      const conversation = readObject(readObject(response).conversation)
      return { ...readSummary(conversation), messages: readList(conversation.messages, readMessage) }
    },
  )
}

export function createTicket(body: TicketInput) {
  const init = { method: 'POST', body, timeoutMs: HISTORY_TIMEOUT_MS }
  return request<unknown>('/chat/tickets', init).then((response) => {
    const { ticket, created } = readObject(response)
    if (typeof created !== 'boolean') throw unexpectedChatResponse()
    return { ticket: { id: readString(readObject(ticket).id) }, created }
  })
}
