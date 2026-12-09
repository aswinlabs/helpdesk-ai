import { createRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import AuthForm from '../auth/AuthForm'
import SessionSkeleton from '../SessionSkeleton'
import ChatThread from './ChatThread'
import Composer from './Composer'
import MessageList from './MessageList'
import Sidebar from './Sidebar'

const session = { verifySession: async () => true, isSessionCurrent: () => true, onSessionExpired: () => {} }

describe('chat & auth UI accessibility and states', () => {
  it('renders MessageList typing indicator with role="status" and slow message', () => {
    const html = renderToStaticMarkup(
      <MessageList
        messages={[]}
        pending={{ message: 'Hello', requestId: 'r1', status: 'sending' }}
        slow={true}
        session={session}
        email="a@example.com"
        onCategory={vi.fn()}
        onAskProduct={vi.fn()}
        empty={<p>Empty</p>}
      />,
    )

    expect(html).toContain('role="log"')
    expect(html).toContain('role="status"')
    expect(html).toContain('This is taking longer than usual…')
    expect(html).toContain('Hello')
  })

  it('renders MessageList failed state with alert, Retry, and Edit message actions', () => {
    const html = renderToStaticMarkup(
      <MessageList
        messages={[]}
        pending={{
          message: 'Lost message',
          requestId: 'r1',
          status: 'failed',
          error: 'Network failed',
          retry: true,
        }}
        slow={false}
        onRetry={vi.fn()}
        onEdit={vi.fn()}
        session={session}
        email="a@example.com"
        onCategory={vi.fn()}
        onAskProduct={vi.fn()}
        empty={<p>Empty</p>}
      />,
    )

    expect(html).toContain('role="alert"')
    expect(html).toContain('Network failed')
    expect(html).toContain('Retry')
    expect(html).toContain('Edit message')
  })

  it('renders product cards in place of the text version, and old messages as text', () => {
    const product = { sku: 'NS-4003', name: 'Gift Card', price: '$25, $50 or $100', colors: ['digital'], detail: 'emailed' }
    const html = renderToStaticMarkup(
      <MessageList
        messages={[
          { id: 'm1', role: 'assistant', content: 'Old text reply', createdAt: '2026-01-01' },
          {
            id: 'm2', role: 'assistant', content: 'Text version', createdAt: '2026-01-01',
            ui: { type: 'products', title: 'Our Accessories', category: 'Accessories', products: [product] },
          },
        ]}
        pending={null}
        slow={false}
        session={session}
        email="a@example.com"
        onCategory={vi.fn()}
        onAskProduct={vi.fn()}
        empty={null}
      />,
    )

    expect(html).toContain('Old text reply')
    expect(html).toContain('Ask about this product')
    expect(html).toContain('SKU NS-4003')
    expect(html).toContain('digital')
    expect(html).not.toContain('Text version')
  })

  it('formats assistant replies while preserving user text and ignoring model-generated HTML', () => {
    const html = renderToStaticMarkup(
      <MessageList
        messages={[
          { id: 'm1', role: 'user', content: '**Show me the daypack**', createdAt: '2026-01-01' },
          {
            id: 'm2', role: 'assistant', createdAt: '2026-01-01',
            content: '**Summit Daypack 20L (NS-1001)**\n- Price: $49.00 USD\n– Colors: black, olive\n\n<img src="https://example.com/image.png">',
          },
        ]}
        pending={null}
        slow={false}
        session={session}
        email="a@example.com"
        onCategory={vi.fn()}
        onAskProduct={vi.fn()}
        empty={null}
      />,
    )

    expect(html).toContain('**Show me the daypack**')
    expect(html).toContain('<p><strong>Summit Daypack 20L (NS-1001)</strong></p>')
    expect(html).toMatch(/<ul>\s*<li>Price: \$49\.00 USD<\/li>\s*<li>Colors: black, olive<\/li>\s*<\/ul>/)
    expect(html).not.toContain('example.com/image.png')
  })

  it('offers refund help, and shows the ticket once one is saved', () => {
    const render = (ticketId?: string) => renderToStaticMarkup(
      <MessageList
        messages={[{
          id: 'm1', role: 'assistant', content: 'I cannot check it.', createdAt: '2026-01-01',
          ui: { type: 'refund_help', ticketId },
        }]}
        pending={null}
        slow={false}
        conversationId="c1"
        session={session}
        email="a@example.com"
        onCategory={vi.fn()}
        onAskProduct={vi.fn()}
        empty={null}
      />,
    )

    expect(render()).toContain('Save ticket')
    expect(render()).toContain('without notifying support')
    expect(render()).toContain('a@example.com')
    expect(render()).not.toContain('Ticket created')
    expect(render('RF-1234ABCD')).toContain('Ticket created: RF-1234ABCD')
  })

  it('renders Sidebar active item with aria-current="page" and collapse button', () => {
    const html = renderToStaticMarkup(
      <Sidebar
        conversations={[
          { id: 'c1', title: 'Shipping question', updatedAt: '2026-01-01T10:00:00Z' },
          { id: 'c2', title: 'Return policy', updatedAt: '2026-01-01T11:00:00Z' },
        ]}
        error={null}
        activeId="c2"
        onRefresh={vi.fn()}
        onNewChat={vi.fn()}
        onOpen={vi.fn()}
        onCollapse={vi.fn()}
      />,
    )

    expect(html).toContain('aria-label="Hide chats"')
    expect(html).toContain('aria-current="page"')
    expect(html).toContain('Return policy')
  })

  it('renders Composer disabled and readOnly states cleanly', () => {
    const html = renderToStaticMarkup(
      <Composer
        inputRef={createRef()}
        initialDraft="Draft text"
        focusOnMount={false}
        sending={true}
        disabled={true}
        onDraftChange={vi.fn()}
        onSubmit={vi.fn(() => true)}
      />,
    )

    expect(html).toContain('readOnly=""')
    expect(html).toContain('disabled=""')
    expect(html).toContain('aria-label="Send message"')
    expect(html).toContain('Draft text')
  })

  it('keeps Send enabled for a new draft after a message is rejected', () => {
    const html = renderToStaticMarkup(
      <ChatThread
        {...session}
        email="a@example.com"
        initialDraft="Hi"
        pending={{ message: 'Blocked message', requestId: 'r1', status: 'failed', error: 'Message rejected', retry: false }}
        replies={[]}
        focusOnOpen={false}
        onDraftChange={vi.fn()}
        onSubmit={vi.fn(() => true)}
        onRetry={vi.fn()}
        onNewChat={vi.fn()}
      />,
    )

    expect(html).toContain('Message rejected')
    expect(html).toContain('Edit message')
    const sendButton = html.match(/<button\b[^>]*aria-label="Send message"[^>]*>/)?.[0]
    expect(sendButton).toBeDefined()
    expect(sendButton).not.toContain(' disabled=""')
  })

  it('renders AuthForm invalid field linkage and busy status', () => {
    const html = renderToStaticMarkup(
      <AuthForm
        mode="sign-in"
        email="user@example.com"
        password="secret"
        showPassword={false}
        busy={true}
        wakingUp={false}
        moveFocus={false}
        canSubmit={false}
        error={{ message: 'Invalid email or password.', retry: false, invalid: 'both' }}
        onEmailChange={vi.fn()}
        onPasswordChange={vi.fn()}
        onTogglePassword={vi.fn()}
        onChangeMode={vi.fn()}
        onSubmit={vi.fn()}
      />,
    )

    expect(html).toContain('aria-invalid="true"')
    expect(html).toContain('aria-describedby="auth-error"')
    expect(html).toContain('Signing in…')
    expect(html).toContain('Invalid email or password.')
  })

  it('renders SessionSkeleton as a skeleton initially and switches to a spinner when waking up', () => {
    const initialHtml = renderToStaticMarkup(<SessionSkeleton pathname="/login" wakingUp={false} />)
    expect(initialHtml).toContain('Checking your session…')
    expect(initialHtml).not.toContain('Still connecting…')

    const wakingHtml = renderToStaticMarkup(<SessionSkeleton pathname="/" wakingUp={true} />)
    expect(wakingHtml).toContain('role="status"')
    expect(wakingHtml).toContain('Still connecting…')
    expect(wakingHtml).toContain('This can take up to a minute.')
    expect(wakingHtml).toContain('motion-safe:animate-spin')
  })

  it('shows a visible session status without starter prompts on new chat', () => {
    const html = renderToStaticMarkup(<SessionSkeleton pathname="/" wakingUp={false} />)

    expect(html).toMatch(/<p role="status" class="(?![^"]*\bsr-only\b)[^"]*">Checking your session…<\/p>/)
    expect(html).not.toContain('I need a refund')
    expect(html).not.toContain('What is the return window?')
  })
})
