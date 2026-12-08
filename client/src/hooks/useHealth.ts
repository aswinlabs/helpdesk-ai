import { useCallback, useEffect, useState } from 'react'
import { health, type Health } from '../api'
import { describeError } from '../utils/errors'

interface State {
  data: Health | null
  loading: boolean
  error: string | null
}

const LOADING: State = { data: null, loading: true, error: null }

export function useHealth() {
  const [state, setState] = useState<State>(LOADING)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller

    health({ signal }).then(
      (data) => {
        if (!signal.aborted) setState({ data, loading: false, error: null })
      },
      (err: unknown) => {
        if (!signal.aborted) setState({ data: null, loading: false, error: describeError(err) })
      },
    )

    return () => controller.abort()
  }, [attempt])

  const reload = useCallback(() => {
    setState(LOADING)
    setAttempt((n) => n + 1)
  }, [])

  return { ...state, reload }
}
