import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { login, logout, me, signup, type AuthUser } from '../api'
import { ApiError } from '../api/http'
import { chatReturnTo } from '../routes/chatReturnTo'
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

const SESSION_EVENT = 'helpdesk-session-change'

function notifySessionChange() {
  try {
    localStorage.setItem(SESSION_EVENT, `${Date.now()}-${Math.random()}`)
  } catch {
    // Focus and request-time checks also work when storage is unavailable.
  }
}

function invalidFields(err: unknown): FormError['invalid'] {
  if (!(err instanceof ApiError)) return undefined
  if (err.code === 'EMAIL_TAKEN') return 'email'
  if (err.code === 'UNAUTHORIZED' || err.code === 'VALIDATION_ERROR') return 'both'
  return undefined
}

export function useAuth(mode: AuthMode = 'sign-in') {
  const navigate = useNavigate()
  const { state } = useLocation()
  const returnTo = chatReturnTo(state?.returnTo)
  const [session, setSession] = useState<Session>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<FormError | null>(null)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState<FormError | null>(null)
  const activeUser = useRef<AuthUser | null>(null)
  const sessionCheck = useRef<{ user: AuthUser; result: Promise<boolean>; pending: boolean } | null>(null)
  const user = session.status === 'signed-in' ? session.user : null
  // True once the user has signed in or out, so a page load never moves focus.
  const [moveFocus, setMoveFocus] = useState(false)
  const wakingUp = useSlowRequest(session.status === 'loading' || busy)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller

    me({ signal }).then(
      ({ user }) => {
        if (signal.aborted) return
        activeUser.current = user
        setSession({ status: 'signed-in', user })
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
    navigate(mode === 'sign-in' ? '/signup' : '/login', { state: { returnTo } })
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
    if (!error?.retry) setError(null)
    try {
      const authenticate = mode === 'sign-in' ? login : signup
      const { user } = await authenticate(validated.data)
      activeUser.current = user
      setError(null)
      setSession({ status: 'signed-in', user })
      setMoveFocus(true)
      setEmail('')
      setPassword('')
      setShowPassword(false)
      notifySessionChange()
      navigate(returnTo ?? '/', { replace: true })
    } catch (err) {
      const message = describeError(err, mode === 'sign-in' ? mode : undefined)
      if (message) setError({ message, retry: isRetryable(err), invalid: invalidFields(err) })
    } finally {
      setBusy(false)
    }
  }

  const isSessionCurrent = useCallback(() => user !== null && activeUser.current === user, [user])

  const expireSession = useCallback(() => {
    if (!isSessionCurrent()) return
    activeUser.current = null
    sessionCheck.current = null
    setError(null)
    setSigningOut(false)
    setSignOutError(null)
    setSession({ status: 'signed-out' })
    setMoveFocus(true)
    navigate('/login', { replace: true })
  }, [isSessionCurrent, navigate])

  const verifySession = useCallback((refresh = false): Promise<boolean> => {
    if (!user || !isSessionCurrent()) return Promise.resolve(false)
    if (!refresh && sessionCheck.current?.user === user && sessionCheck.current.pending) {
      return sessionCheck.current.result
    }

    const result: Promise<boolean> = me().then(
      ({ user: verified }) => {
        if (!isSessionCurrent()) return false
        if (sessionCheck.current?.result !== result) return sessionCheck.current?.result ?? false
        if (verified.id === user.id) return true
        expireSession()
        return false
      },
      (err: unknown) => {
        if (!isSessionCurrent()) return false
        if (sessionCheck.current?.result !== result) return sessionCheck.current?.result ?? false
        if (err instanceof ApiError && err.status === 401) {
          expireSession()
          return false
        }
        throw err
      },
    ).finally(() => {
      if (sessionCheck.current?.result === result) sessionCheck.current.pending = false
    })
    sessionCheck.current = { user, result, pending: true }
    return result
  }, [user, isSessionCurrent, expireSession])

  useEffect(() => {
    if (!user) return
    const checkOnFocus = () => {
      if (document.visibilityState === 'visible') void verifySession().catch(() => {})
    }
    const checkOnStorage = (event: StorageEvent) => {
      if (event.key === SESSION_EVENT) void verifySession(true).catch(() => {})
    }
    window.addEventListener('focus', checkOnFocus)
    window.addEventListener('storage', checkOnStorage)
    document.addEventListener('visibilitychange', checkOnFocus)
    return () => {
      window.removeEventListener('focus', checkOnFocus)
      window.removeEventListener('storage', checkOnStorage)
      document.removeEventListener('visibilitychange', checkOnFocus)
    }
  }, [user, verifySession])

  async function signOut() {
    if (signingOut || !isSessionCurrent()) return
    setSigningOut(true)
    setSignOutError(null)
    try {
      if (!await verifySession() || !isSessionCurrent()) return
      await logout()
      if (!isSessionCurrent()) return
      notifySessionChange()
      expireSession()
    } catch (err) {
      if (!isSessionCurrent()) return
      const message = describeError(err)
      if (message) setSignOutError({ message, retry: isRetryable(err) })
      else expireSession()
    } finally {
      if (isSessionCurrent()) setSigningOut(false)
    }
  }

  return {
    session,
    wakingUp,
    retrySession,
    signOut,
    signingOut,
    signOutError,
    expireSession,
    verifySession,
    isSessionCurrent,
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
