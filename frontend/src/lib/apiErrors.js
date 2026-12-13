import { ApiError } from './api'

export const SESSION_EXPIRED_MESSAGE = 'Your session has expired. Log in again to continue.'

// True when the login is missing or no longer accepted, whichever side noticed first.
export function isSessionError(error) {
  return (
    error instanceof ApiError &&
    (error.status === 401 || error.code === 'unauthorized' || error.code === 'not_signed_in')
  )
}

// A request that never got an answer. For a change like a delete, the server may or may not have acted.
export function isConnectionError(error) {
  return error instanceof ApiError && (error.code === 'network_error' || error.code === 'timeout')
}
