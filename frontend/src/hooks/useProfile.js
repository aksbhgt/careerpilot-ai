import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api'
import { normalizeProfile } from '../lib/profile'

const EMPTY_PROFILE = normalizeProfile({})

export function useProfile() {
  const [state, setState] = useState({
    status: 'loading',
    profile: EMPTY_PROFILE,
    error: null,
  })
  const [attempt, setAttempt] = useState(0)
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    api
      .get('/api/profile', { signal: controller.signal, coldStartRetry: true })
      .then((result) => {
        if (!controller.signal.aborted) {
          setState({ status: 'ready', profile: normalizeProfile(result), error: null })
        }
      })
      .catch((error) => {
        if (error?.name === 'AbortError' || controller.signal.aborted) return
        setState({ status: 'error', profile: EMPTY_PROFILE, error })
      })
    return () => {
      controller.abort()
    }
  }, [attempt])

  useEffect(() => {
    if (state.status !== 'loading') return
    const timer = setTimeout(() => setSlow(true), 4000)
    return () => clearTimeout(timer)
  }, [state.status, attempt])

  const retry = useCallback(() => {
    setSlow(false)
    setState({ status: 'loading', profile: EMPTY_PROFILE, error: null })
    setAttempt((current) => current + 1)
  }, [])

  const updateProfile = useCallback((profile) => {
    setState({ status: 'ready', profile: normalizeProfile(profile), error: null })
  }, [])

  return { ...state, slow: slow && state.status === 'loading', retry, updateProfile }
}
