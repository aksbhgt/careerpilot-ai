export const COLD_START_RETRY_MAX_MS = 120_000
export const COLD_START_RETRY_INITIAL_MS = 1_000
export const COLD_START_RETRY_MAX_DELAY_MS = 5_000

const RETRYABLE_STATUS_CODES = new Set([502, 503, 504])

export function isColdStartRetryableError(error) {
  if (!error || typeof error !== 'object') return false
  // Temporary connection failures / cold-start resets.
  if (error.status === 0 && (error.code === 'network_error' || error.code === 'timeout')) return true
  // Temporary backend availability errors.
  return RETRYABLE_STATUS_CODES.has(error.status)
}

export function nextColdStartDelayMs(previousDelayMs = 0) {
  if (!previousDelayMs) return COLD_START_RETRY_INITIAL_MS
  return Math.min(previousDelayMs * 2, COLD_START_RETRY_MAX_DELAY_MS)
}

export function shouldContinueColdStartRetry({ startedAt, now = Date.now(), maxMs = COLD_START_RETRY_MAX_MS }) {
  return now - startedAt < maxMs
}

export function createAbortError() {
  const error = new Error('The operation was aborted.')
  error.name = 'AbortError'
  return error
}

export function sleep(ms, signal) {
  if (signal?.aborted) return Promise.reject(createAbortError())
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener?.('abort', onAbort)
      resolve()
    }, ms)
    function onAbort() {
      clearTimeout(timer)
      reject(createAbortError())
    }
    signal?.addEventListener?.('abort', onAbort, { once: true })
  })
}
