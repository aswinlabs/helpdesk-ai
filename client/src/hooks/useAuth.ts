import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { login, logout, me, signup, type AuthUser } from '../api'
import { ApiError } from '../api/http'
import { describeError, isRetryable } from '../utils/errors'
import { sanitizeEmailInput, validateAuthCredentials } from '../utils/validation'
import { useSlowRequest } from './useSlowRequest'

export type AuthMode = 'sign-in' | 'create-account'

export interface FormError {
  message: string
  retry: boolean
  /** Set when the error is about what was typed. */
  invalid?: 'email' | 'password' | 'both'
}

type Session =
  | { status: 'loading' | 'signed-out' }
  | { status: 'failed'; message: string; retry: boolean }
  | { status: 'signed-in'; user: AuthUser }

function invalidFields(err: unknown): FormError['invalid'] {
  if (!(err instanceof ApiError)) return undefined
  if (err.code === 'EMAIL_TAKEN') return 'email'
  if (err.code === 'UNAUTHORIZED' || err.code === 'VALIDATION_ERROR') return 'both'
  return undefined
}

export function useAuth(mode: AuthMode = 'sign-in') {
  const navigate = useNavigate()
  const [session, setSession] = useState<Session>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<FormError | null>(null)
  // True once the user has signed in or out, so a page load never moves focus.
  const [moveFocus, setMoveFocus] = useState(false)
  const wakingUp = useSlowRequest(session.status === 'loading' || busy)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller

    me({ signal }).then(
      ({ user }) => {
        if (!signal.aborted) setSession({ status: 'signed-in', user })
      },
      (err: unknown) => {
        if (signal.aborted) return
        const message = describeError(err)
        setSession(
          message ? { status: 'failed', message, retry: isRetryable(err) } : { status: 'signed-out' },
        )
      },
    )

    return () => controller.abort()
  }, [attempt])

  useEffect(() => {
    setPassword('')
    setShowPassword(false)
    setError(null)
  }, [mode])

  function retrySession() {
    setSession({ status: 'loading' })
    setAttempt((n) => n + 1)
  }

  function changeMode() {
    navigate(mode === 'sign-in' ? '/signup' : '/login')
  }

  const canSubmit = !busy && email.trim() !== '' && password !== ''

  async function submit() {
    if (!canSubmit) return

    const validated = validateAuthCredentials(email, password)
    if (!validated.ok) {
      setError({ message: validated.message, retry: false, invalid: validated.field })
      return
    }

    setBusy(true)
    setError(null)
    try {
      const authenticate = mode === 'sign-in' ? login : signup
      const { user } = await authenticate(validated.data)
      setSession({ status: 'signed-in', user })
      setMoveFocus(true)
      setEmail('')
      setPassword('')
      setShowPassword(false)
      navigate('/', { replace: true })
    } catch (err) {
      const message = describeError(err, mode === 'sign-in' ? mode : undefined)
      if (message) setError({ message, retry: isRetryable(err), invalid: invalidFields(err) })
    } finally {
      setBusy(false)
    }
  }

  function finishSignOut() {
    setSession({ status: 'signed-out' })
    setMoveFocus(true)
    navigate('/login', { replace: true })
  }

  async function signOut() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await logout()
      finishSignOut()
    } catch (err) {
      const message = describeError(err)
      if (message) setError({ message, retry: isRetryable(err) })
      else finishSignOut()
    } finally {
      setBusy(false)
    }
  }

  return {
    session,
    wakingUp,
    retrySession,
    signOut,
    form: {
      mode,
      email,
      password,
      showPassword,
      busy,
      wakingUp,
      moveFocus,
      canSubmit,
      error,
      onEmailChange: (value: string) => {
        setEmail(sanitizeEmailInput(value))
        setError(null)
      },
      onPasswordChange: (value: string) => {
        setPassword(value)
        setError(null)
      },
      onTogglePassword: () => setShowPassword((visible) => !visible),
      onChangeMode: changeMode,
      onSubmit: submit,
    },
  }
}
