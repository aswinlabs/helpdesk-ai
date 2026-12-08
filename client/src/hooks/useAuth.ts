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

function readSessionMarker() {
  try {
    return localStorage.getItem(SESSION_EVENT)
  } catch {
    return null
  }
}

function notifySessionChange() {
  const marker = `${Date.now()}-${Math.random()}`
  try {
    localStorage.setItem(SESSION_EVENT, marker)
    return marker
  } catch {
    // Focus and request-time checks also work when storage is unavailable.
    return null
  }
}

function withAuthLock<T>(action: () => Promise<T>): Promise<T> {
  return navigator.locks ? navigator.locks.request(SESSION_EVENT, action) : action()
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
  const sessionMarker = useRef<string | null>(null)
  const submitting = useRef(false)
  const loggingOut = useRef(false)
  const sessionCheck = useRef<{ user: AuthUser; result: Promise<boolean>; pending: boolean } | null>(null)
  const mounted = useRef(true)
  const user = session.status === 'signed-in' ? session.user : null
  // True once the user has signed in or out, so a page load never moves focus.
  const [moveFocus, setMoveFocus] = useState(false)
  const wakingUp = useSlowRequest(session.status === 'loading' || busy)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const marker = readSessionMarker()
    const changedWhileLoading = () => {
      if (signal.aborted) return true
      if (readSessionMarker() === marker) return false
      setAttempt((n) => n + 1)
      return true
    }

    me({ signal }).then(
      ({ user }) => {
        if (changedWhileLoading()) return
        sessionMarker.current = marker
        activeUser.current = user
        setSession({ status: 'signed-in', user })
      },
      (err: unknown) => {
        if (changedWhileLoading()) return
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
    if (!canSubmit || submitting.current) return

    const validated = validateAuthCredentials(email, password)
    if (!validated.ok) {
      setError({ message: validated.message, retry: false, invalid: validated.field })
      return
    }

    submitting.current = true
    setBusy(true)
    if (!error?.retry) setError(null)
    try {
      const authenticate = mode === 'sign-in' ? login : signup
      await withAuthLock(async () => {
        const { user } = await authenticate(validated.data)
        if (!mounted.current) return
        sessionMarker.current = notifySessionChange()
        activeUser.current = user
        setError(null)
        setSession({ status: 'signed-in', user })
        setMoveFocus(true)
        setEmail('')
        setPassword('')
        setShowPassword(false)
        navigate(returnTo ?? '/', { replace: true })
      })
    } catch (err) {
      if (!mounted.current) return
      const message = describeError(err, mode === 'sign-in' ? mode : undefined)
      if (message) setError({ message, retry: isRetryable(err), invalid: invalidFields(err) })
    } finally {
      submitting.current = false
      if (mounted.current) setBusy(false)
    }
  }

  const isSessionCurrent = useCallback(() =>
    user !== null && activeUser.current === user && sessionMarker.current === readSessionMarker(),
  [user])

  const expireSession = useCallback(() => {
    if (!user || activeUser.current !== user) return
    activeUser.current = null
    sessionCheck.current = null
    setError(null)
    setSigningOut(false)
    setSignOutError(null)
    setSession({ status: 'signed-out' })
    setMoveFocus(true)
    navigate('/login', { replace: true })
  }, [user, navigate])

  const verifySession = useCallback((refresh = false): Promise<boolean> => {
    if (!user || !isSessionCurrent()) {
      expireSession()
      return Promise.resolve(false)
    }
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
      if ((event.key === SESSION_EVENT || event.key === null) && !isSessionCurrent()) expireSession()
    }
    window.addEventListener('focus', checkOnFocus)
    window.addEventListener('storage', checkOnStorage)
    document.addEventListener('visibilitychange', checkOnFocus)
    if (!isSessionCurrent()) expireSession()
    return () => {
      window.removeEventListener('focus', checkOnFocus)
      window.removeEventListener('storage', checkOnStorage)
      document.removeEventListener('visibilitychange', checkOnFocus)
    }
  }, [user, verifySession, isSessionCurrent, expireSession])

  async function signOut() {
    if (loggingOut.current || !isSessionCurrent()) return
    loggingOut.current = true
    setSigningOut(true)
    setSignOutError(null)
    try {
      await withAuthLock(async () => {
        if (!await verifySession(true) || !mounted.current || !isSessionCurrent()) return
        await logout()
        if (!mounted.current) return
        sessionMarker.current = notifySessionChange()
        expireSession()
      })
    } catch (err) {
      if (!mounted.current || !isSessionCurrent()) return
      const message = describeError(err)
      if (message) setSignOutError({ message, retry: isRetryable(err) })
      else expireSession()
    } finally {
      loggingOut.current = false
      if (mounted.current && isSessionCurrent()) setSigningOut(false)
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
