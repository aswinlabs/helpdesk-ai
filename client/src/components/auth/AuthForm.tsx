import { useEffect, useRef } from 'react'
import type { FormError } from '../../hooks/useAuth'
import { focusOnMount } from '../../utils/focus'
import { ErrorBanner, PillButton, PillInput, Skeleton, Wordmark } from '../ui'
import WakingUpHint from './WakingUpHint'

const ERROR_ID = 'auth-error'

export interface AuthFormProps {
  mode: 'sign-in' | 'create-account'
  email: string
  password: string
  showPassword: boolean
  busy: boolean
  wakingUp: boolean
  moveFocus: boolean
  canSubmit: boolean
  error: FormError | null
  onEmailChange: (value: string) => void
  onPasswordChange: (value: string) => void
  onTogglePassword: () => void
  onChangeMode: () => void
  onSubmit: () => void
}

export default function AuthForm({
  mode,
  email,
  password,
  showPassword,
  busy,
  wakingUp,
  moveFocus,
  canSubmit,
  error,
  onEmailChange,
  onPasswordChange,
  onTogglePassword,
  onChangeMode,
  onSubmit,
}: AuthFormProps) {
  const signingIn = mode === 'sign-in'
  const submitLabel = signingIn ? 'Sign in' : 'Create account'
  const pendingLabel = signingIn ? 'Signing in…' : 'Creating account…'
  const emailInvalid = error?.invalid === 'email' || error?.invalid === 'both'
  const passwordInvalid = error?.invalid === 'password' || error?.invalid === 'both'
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const retryRef = useRef<HTMLButtonElement>(null)
  const submitRef = useRef<HTMLButtonElement>(null)

  // The submit button is disabled while pending, which drops focus to the page.
  useEffect(() => {
    if (busy || !error || document.activeElement !== document.body) return
    if (error.invalid === 'email') emailRef.current?.focus()
    else if (error.invalid) passwordRef.current?.focus()
    else (retryRef.current ?? submitRef.current)?.focus()
  }, [busy, error])

  return (
    <div className="motion-safe:transition-[opacity,translate] motion-safe:duration-300 motion-safe:ease-out motion-safe:starting:translate-y-1 motion-safe:starting:opacity-0">
      <Wordmark className="mb-3" />

      <h1
        id="auth-heading"
        ref={moveFocus ? focusOnMount : undefined}
        tabIndex={-1}
        className="outline-none mb-8 text-center font-sans text-[18px] leading-[1.45] font-[540] tracking-[-0.0075em] text-slate-200/90">
        {signingIn ? 'Sign in to your account' : 'Create your account'}
      </h1>

      <form
        aria-labelledby="auth-heading"
        className="grid grid-cols-1 gap-3.5"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit()
        }}
      >
        {error && (
          <ErrorBanner
            id={ERROR_ID}
            message={error.message}
            onRetry={error.retry ? onSubmit : undefined}
            retrying={busy}
            retryRef={retryRef}
          />
        )}

        <div>
          <label htmlFor="auth-email" className="sr-only">
            Email
          </label>
          <PillInput
            ref={emailRef}
            id="auth-email"
            name="email"
            aria-invalid={emailInvalid}
            aria-describedby={emailInvalid ? ERROR_ID : undefined}
            type="email"
            autoComplete="username"
            spellCheck={false}
            autoCapitalize="none"
            enterKeyHint="next"
            maxLength={254}
            placeholder="Email address"
            required
            readOnly={busy}
            value={email}
            onChange={(event) => onEmailChange(event.target.value)}
          />
        </div>

        <div>
          <label htmlFor="auth-password" className="sr-only">
            Password
          </label>
          <PillInput
            ref={passwordRef}
            id="auth-password"
            name="password"
            aria-invalid={passwordInvalid}
            aria-describedby={passwordInvalid ? ERROR_ID : undefined}
            type={showPassword ? 'text' : 'password'}
            autoComplete={signingIn ? 'current-password' : 'new-password'}
            enterKeyHint="done"
            placeholder={signingIn ? 'Password' : 'Password (8+ characters)'}
            required
            readOnly={busy}
            value={password}
            onChange={(event) => onPasswordChange(event.target.value)}
            endAdornment={
              <>
                <PillButton
                  variant="ghost-light"
                  icon
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={onTogglePassword}
                >
                  <svg
                    aria-hidden="true"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
                    <circle cx="12" cy="12" r="2.5" />
                    {showPassword && <path d="m3 3 18 18" />}
                  </svg>
                </PillButton>
                <PillButton
                  ref={submitRef}
                  type="submit"
                  variant="surface"
                  icon
                  aria-label={busy ? pendingLabel : submitLabel}
                  disabled={!canSubmit}
                >
                  {busy ? (
                    <svg
                      aria-hidden="true"
                      width="17"
                      height="17"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      className="motion-safe:animate-spin"
                    >
                      <path d="M12 3a9 9 0 1 0 9 9" />
                    </svg>
                  ) : (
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
                      <path d="M5 12h14m-6-6 6 6-6 6" />
                    </svg>
                  )}
                </PillButton>
              </>
            }
          />
        </div>

        <p role="status" className="sr-only">
          {busy && pendingLabel}
        </p>
        <WakingUpHint visible={wakingUp} />
      </form>

      <div className="mt-5 flex flex-wrap items-center justify-center gap-x-1.5 text-center font-sans text-[15px] font-[460] text-slate-200">
        <span>{signingIn ? 'New here?' : 'Already have an account?'}</span>
        <PillButton
          variant="text-light"
          onClick={onChangeMode}
          disabled={busy}
        >
          {signingIn ? 'Create an account' : 'Sign in'}
        </PillButton>
      </div>
    </div>
  )
}

export function AuthFormSkeleton({ signup, wakingUp }: { signup: boolean; wakingUp: boolean }) {
  return (
    <>
      <Wordmark className="mb-3" />
      <Skeleton className="mx-auto mb-8 w-fit rounded-full text-[18px] leading-[1.45] font-[540] tracking-[-0.0075em]">
        {signup ? 'Create your account' : 'Sign in to your account'}
      </Skeleton>
      <div className="grid grid-cols-1 gap-3.5">
        <Skeleton className="h-14 rounded-full" />
        <div className="relative">
          <Skeleton className="h-14 rounded-full" />
          <Skeleton className="absolute top-1.5 right-[0.4375rem] size-11 rounded-full" />
        </div>
        <WakingUpHint visible={wakingUp} />
      </div>
      <div className="mt-5 flex min-h-11 items-center justify-center">
        <Skeleton className="rounded-full text-[15px] font-[460]">
          {signup ? 'Already have an account? Sign in' : 'New here? Create an account'}
        </Skeleton>
      </div>
    </>
  )
}
