import { useEffect, useState } from 'react'

const SLOW_REQUEST_MS = 4_000

/** True once a request has stayed pending for SLOW_REQUEST_MS, false when it settles. */
export function useSlowRequest(pending: boolean) {
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    if (!pending) return
    const timer = setTimeout(() => setSlow(true), SLOW_REQUEST_MS)
    return () => {
      clearTimeout(timer)
      setSlow(false)
    }
  }, [pending])

  return slow
}
