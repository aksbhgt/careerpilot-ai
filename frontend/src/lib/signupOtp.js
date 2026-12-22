// Helpers for signup email OTP verification (Supabase-managed OTP).
// OTPs are never generated or stored client-side beyond the in-memory input field.

export const SIGNUP_OTP_LENGTH = 6
export const SIGNUP_RESEND_COOLDOWN_SECONDS = 60

const DIGITS_PATTERN = /^\d+$/

export function normalizeSignupOtp(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, '') : ''
}

export function validateSignupOtp(value) {
  const token = normalizeSignupOtp(value)
  if (!token) {
    return { valid: false, token, error: 'Enter the 6-digit code from your email.' }
  }
  if (!DIGITS_PATTERN.test(token)) {
    return { valid: false, token, error: 'Verification codes contain numbers only.' }
  }
  if (token.length !== SIGNUP_OTP_LENGTH) {
    return {
      valid: false,
      token,
      error: `Enter the ${SIGNUP_OTP_LENGTH}-digit code from your email.`,
    }
  }
  return { valid: true, token, error: null }
}

export function signupOtpErrorMessage(error) {
  const code = error?.code
  if (code === 'otp_expired') {
    return 'This code has expired. Request a new code and try again.'
  }
  if (code === 'invalid_otp' || code === 'token_expired') {
    return 'This code is invalid or has expired. Check the code or request a new one.'
  }
  if (code === 'over_email_send_rate_limit') {
    return 'Too many emails sent. Wait a few minutes and try again.'
  }
  if (code === 'over_request_rate_limit' || error?.status === 429) {
    return 'Too many attempts. Wait a moment and try again.'
  }
  if (code === 'user_already_exists' || code === 'email_exists') {
    return 'An account with this email already exists. Log in instead.'
  }
  if (error?.name === 'AuthRetryableFetchError' || error?.name === 'TypeError') {
    return "Can't reach the server. Check your internet connection and try again."
  }

  const message = typeof error?.message === 'string' ? error.message.toLowerCase() : ''
  if (message.includes('expired')) {
    return 'This code has expired. Request a new code and try again.'
  }
  if (message.includes('invalid') && (message.includes('token') || message.includes('otp') || message.includes('code'))) {
    return 'This code is incorrect. Check the code and try again.'
  }
  if (message.includes('too many') || message.includes('rate')) {
    return 'Too many attempts. Wait a moment and try again.'
  }
  return 'Something went wrong. Please try again.'
}

export function secondsRemaining(untilMs, nowMs = Date.now()) {
  return Math.max(0, Math.ceil((untilMs - nowMs) / 1000))
}

export function classifySignupVerifyResult(result) {
  if (!result || result.error) {
    return { status: 'error', error: result?.error ?? new Error('Verification failed'), session: null, user: null }
  }
  const session = result.data?.session ?? null
  const user = result.data?.user ?? null
  if (session) return { status: 'verified', error: null, session, user }
  // Some configurations may confirm without returning a session.
  if (user) return { status: 'confirmed_no_session', error: null, session: null, user }
  return { status: 'error', error: new Error('Verification did not return a session'), session: null, user: null }
}

export async function runSignupOtpVerification({ email, token, verifySignupOtp }) {
  const normalizedEmail = typeof email === 'string' ? email.trim() : ''
  if (!normalizedEmail) {
    return { status: 'validation_error', validationError: 'Email address is missing.', error: null }
  }
  const otpCheck = validateSignupOtp(token)
  if (!otpCheck.valid) {
    return { status: 'validation_error', validationError: otpCheck.error, error: null }
  }
  try {
    const result = await verifySignupOtp({ email: normalizedEmail, token: otpCheck.token })
    const outcome = classifySignupVerifyResult(result)
    if (outcome.status === 'error') return { ...outcome, validationError: null }
    return { ...outcome, validationError: null }
  } catch (error) {
    return { status: 'error', validationError: null, error, session: null, user: null }
  }
}

export async function runSignupOtpResend({
  email,
  resendSignupOtp,
  nowMs = Date.now(),
  cooldownSeconds = SIGNUP_RESEND_COOLDOWN_SECONDS,
  lastSentAtMs = null,
}) {
  const normalizedEmail = typeof email === 'string' ? email.trim() : ''
  if (!normalizedEmail) {
    return { ok: false, error: new Error('Email address is missing.'), nextAvailableAtMs: lastSentAtMs }
  }
  if (lastSentAtMs) {
    const remaining = secondsRemaining(lastSentAtMs + cooldownSeconds * 1000, nowMs)
    if (remaining > 0) {
      return { ok: false, error: { code: 'cooldown_active', remainingSeconds: remaining }, nextAvailableAtMs: lastSentAtMs + cooldownSeconds * 1000 }
    }
  }
  try {
    const result = await resendSignupOtp(normalizedEmail)
    if (result?.error) {
      const isRateLimit = result.error.code === 'over_email_send_rate_limit' || result.error.status === 429
      return {
        ok: false,
        error: result.error,
        nextAvailableAtMs: isRateLimit ? nowMs + cooldownSeconds * 1000 : lastSentAtMs,
      }
    }
    return { ok: true, error: null, nextAvailableAtMs: nowMs + cooldownSeconds * 1000 }
  } catch (error) {
    return { ok: false, error, nextAvailableAtMs: lastSentAtMs }
  }
}

export const DUPLICATE_SIGNUP_MESSAGE =
  "We couldn't create an account with these details. If you already have an account, please log in or reset your password."

// Supabase may obfuscate an existing confirmed user by returning a user object
// with an explicitly empty identities array (no error). Only classify when the
// identities array is explicitly present and empty.
export function isObfuscatedExistingSignupUser(user) {
  return Array.isArray(user?.identities) && user.identities.length === 0
}

export function classifySignupResult(result) {
  if (!result || result.error) {
    return { status: 'error', error: result?.error ?? new Error('Signup failed') }
  }
  const user = result.data?.user ?? null
  if (isObfuscatedExistingSignupUser(user)) {
    return { status: 'existing_user_obfuscated', error: null, user }
  }
  return { status: 'ok', error: null, user, session: result.data?.session ?? null }
}
