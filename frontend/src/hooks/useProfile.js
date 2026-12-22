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

  useEffect(() => {
    let active = true
    api
      .get('/api/profile')
      .then((result) => {
        if (active) {
          setState({ status: 'ready', profile: normalizeProfile(result), error: null })
        }
      })
      .catch((error) => {
        if (active) setState({ status: 'error', profile: EMPTY_PROFILE, error })
      })
    return () => {
      active = false
    }
  }, [attempt])

  const retry = useCallback(() => {
    setState({ status: 'loading', profile: EMPTY_PROFILE, error: null })
    setAttempt((current) => current + 1)
  }, [])

  const updateProfile = useCallback((profile) => {
    setState({ status: 'ready', profile: normalizeProfile(profile), error: null })
  }, [])

  return { ...state, retry, updateProfile }
}
