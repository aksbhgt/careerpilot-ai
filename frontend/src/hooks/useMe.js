import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'

// Loads the logged-in user from the backend (GET /api/me). The backend verifies the Supabase
// token and returns the identity it found, so this is the source of truth for who is logged in.
export function useMe() {
  const [state, setState] = useState({ status: 'loading', me: null, error: null })
  const [attempt, setAttempt] = useState(0)
  const [slow, setSlow] = useState(false)
  const activeRef = useRef(true)

  useEffect(() => {
    activeRef.current = true
    return () => {
      activeRef.current = false
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    api
      .get('/api/me', { signal: controller.signal, coldStartRetry: true })
      .then((me) => {
        if (!controller.signal.aborted) setState({ status: 'ready', me, error: null })
      })
      .catch((error) => {
        if (error?.name === 'AbortError' || controller.signal.aborted) return
        setState({ status: 'error', me: null, error })
      })
    return () => {
      controller.abort()
    }
  }, [attempt])

  // The free backend can take about a minute to wake up. After a few seconds, say so.
  useEffect(() => {
    if (state.status !== 'loading') return
    const timer = setTimeout(() => setSlow(true), 4000)
    return () => clearTimeout(timer)
  }, [state.status, attempt])

  const retry = useCallback(() => {
    setSlow(false)
    setState({ status: 'loading', me: null, error: null })
    setAttempt((n) => n + 1)
  }, [])

  // Refreshes GET /api/me in place without clearing the displayed email while the request runs.
  const refresh = useCallback(async () => {
    const controller = new AbortController()
    try {
      const me = await api.get('/api/me', { signal: controller.signal, coldStartRetry: true })
      if (activeRef.current) setState({ status: 'ready', me, error: null })
      return { ok: true, me, error: null }
    } catch (error) {
      if (error?.name === 'AbortError') return { ok: false, me: null, error, aborted: true }
      if (activeRef.current) setState({ status: 'error', me: null, error })
      return { ok: false, me: null, error }
    }
  }, [])

  return { ...state, slow: slow && state.status === 'loading', retry, refresh }
}
