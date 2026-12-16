import { supabase } from './supabaseClient'

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/+$/, '')

// The free Render plan can take about a minute to wake up, so wait that long by default.
const DEFAULT_TIMEOUT_MS = 60_000

// Every failed request becomes one of these. Show `message` to the user and
// branch on `code` in code (for example 'unauthorized' or 'usage_limit_reached').
export class ApiError extends Error {
  constructor({ status, code, message, details }) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

// A safe message for any caught error.
export function errorMessage(error) {
  return error instanceof ApiError ? error.message : 'Something went wrong. Please try again.'
}

async function getAccessToken() {
  // getSession() refreshes an expired token automatically.
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session) {
    throw new ApiError({
      status: 401,
      code: 'not_signed_in',
      message: 'Please log in to continue.',
    })
  }
  return data.session.access_token
}

async function request(path, { method = 'GET', body, auth = true, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const headers = {}
  if (auth) headers.Authorization = `Bearer ${await getAccessToken()}`

  let payload
  if (body instanceof FormData) {
    payload = body // the browser sets the multipart Content-Type itself
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }

  let response
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: payload,
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    if (error.name === 'TimeoutError') {
      throw new ApiError({
        status: 0,
        code: 'timeout',
        message: 'The server took too long to respond. Please try again.',
      })
    }
    throw new ApiError({
      status: 0,
      code: 'network_error',
      message: "Can't reach the server. Check your internet connection and try again.",
    })
  }

  if (response.status === 204) return null

  // Errors from our backend are JSON, but a proxy or host error page may not be.
  const data = await response.json().catch(() => null)

  if (!response.ok) {
    const failure = data?.error
    throw new ApiError({
      status: response.status,
      code: failure?.code ?? 'unknown_error',
      message: failure?.message ?? 'Something went wrong. Please try again.',
      details: failure?.details,
    })
  }

  return data
}


async function download(path, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const headers = {
    Authorization: `Bearer ${await getAccessToken()}`,
  }

  let response
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    if (error.name === 'TimeoutError') {
      throw new ApiError({
        status: 0,
        code: 'timeout',
        message: 'The server took too long to respond. Please try again.',
      })
    }
    throw new ApiError({
      status: 0,
      code: 'network_error',
      message: "Can't reach the server. Check your internet connection and try again.",
    })
  }

  if (!response.ok) {
    const data = await response.json().catch(() => null)
    const failure = data?.error
    throw new ApiError({
      status: response.status,
      code: failure?.code ?? 'unknown_error',
      message: failure?.message ?? 'Something went wrong. Please try again.',
      details: failure?.details,
    })
  }

  return response.blob()
}

export const api = {
  get: (path, options) => request(path, { ...options, method: 'GET' }),
  download,
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
  delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
}
