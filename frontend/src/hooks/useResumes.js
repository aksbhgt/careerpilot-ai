import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api'

const LIST_PATH = '/api/resume?limit=50'

// Loads the user's saved resumes. `reload` refreshes quietly (the list stays visible);
// `retry` starts over with the loading state.
export function useResumes() {
  const [state, setState] = useState({ status: 'loading', items: [], error: null })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    api
      .get(LIST_PATH)
      .then((data) => {
        if (!active) return
        if (!Array.isArray(data?.items)) throw new Error('Unexpected response')
        setState({ status: 'ready', items: data.items, error: null })
      })
      .catch((error) => active && setState({ status: 'error', items: [], error }))
    return () => {
      active = false
    }
  }, [attempt])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  const retry = useCallback(() => {
    setState({ status: 'loading', items: [], error: null })
    setAttempt((n) => n + 1)
  }, [])

  return { ...state, reload, retry }
}
