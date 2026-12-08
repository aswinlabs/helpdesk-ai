import { createRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import AuthForm from '../auth/AuthForm'
import Composer from './Composer'
import MessageList from './MessageList'
import Sidebar from './Sidebar'

describe('chat & auth UI accessibility and states', () => {
  it('renders MessageList typing indicator with role="status" and slow message', () => {
    const html = renderToStaticMarkup(
      <MessageList
        messages={[]}
        pending={{ message: 'Hello', requestId: 'r1', status: 'sending' }}
        slow={true}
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
        empty={<p>Empty</p>}
      />,
    )

    expect(html).toContain('role="alert"')
    expect(html).toContain('Network failed')
    expect(html).toContain('Retry')
    expect(html).toContain('Edit message')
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
        reviewFailed={false}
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
})
