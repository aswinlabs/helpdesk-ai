import { useEffect, useRef } from 'react'
import type { AuthUser } from '../../api'
import { focusOnMount } from '../../utils/focus'
import { ErrorBanner, PillButton } from '../ui'

interface HomePageProps {
  user: AuthUser
  busy: boolean
  moveFocus: boolean
  error: { message: string; retry: boolean } | null
  onSignOut: () => void
}

export default function HomePage({ user, busy, moveFocus, error, onSignOut }: HomePageProps) {
  const signOutRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!busy && error && document.activeElement === document.body) signOutRef.current?.focus()
  }, [busy, error])

  return (
    <main className="mx-auto flex min-h-dvh max-w-[520px] flex-col items-center justify-center gap-6 px-4 py-12 text-slate-100 scheme-dark sm:px-6">
      <h1
        ref={moveFocus ? focusOnMount : undefined}
        tabIndex={-1}
        className="type-plan-title text-center text-white outline-none"
      >Helpdesk AI</h1>
      <p className="type-quote-serif max-w-full text-center text-slate-200 [overflow-wrap:anywhere]">
        Signed in as {user.email}
      </p>
      {error && (
        <ErrorBanner message={error.message} />
      )}
      <PillButton ref={signOutRef} variant="surface" onClick={onSignOut} disabled={busy}>
        {busy ? 'Signing out…' : error?.retry ? 'Retry sign out' : 'Sign out'}
      </PillButton>
    </main>
  )
}
