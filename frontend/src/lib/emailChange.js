// Pure helpers for Supabase native email-change and OTP verification.
// Secure Email Change sends a separate OTP to both the current and new email
// addresses; each OTP must be verified with the matching address.

export const EMAIL_MAX_LENGTH = 254
export const OTP_MIN_LENGTH = 6
export const OTP_MAX_LENGTH = 6

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const DIGITS_PATTERN = /^\d+$/

const EMAIL_CHANGE_ERROR_MESSAGES = {
  email_address_invalid: 'Enter a valid email address.',
  email_exists: 'That email address is already associated with another account.',
  user_already_exists: 'That email address is already associated with another account.',
  email_address_not_authorized: 'That email address cannot be used. Try a different email address.',
  otp_expired: 'This code is invalid or has expired. Check the code and try again.',
  invalid_otp: 'This code is invalid or has expired. Check the code and try again.',
  token_expired: 'This code has expired. Request a new email change to get a fresh code.',
  over_email_send_rate_limit: 'Too many emails sent. Wait a few minutes and try again.',
  over_request_rate_limit: 'Too many attempts. Wait a few minutes and try again.',
  session_not_found: 'Your session has expired. Log in again to change your email.',
  validation_failed: 'Check the email address and code you entered, then try again.',
}

export function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim() : ''
}

export function emailsEqual(first, second) {
  const a = normalizeEmail(first).toLowerCase()
  const b = normalizeEmail(second).toLowerCase()
  return Boolean(a) && a === b
}

export function validateNewEmail(newEmail, currentEmail = '') {
  const normalizedEmail = normalizeEmail(newEmail)
  if (!normalizedEmail) {
    return { valid: false, normalizedEmail, error: 'Enter a new email address.' }
  }
  if (normalizedEmail.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(normalizedEmail)) {
    return { valid: false, normalizedEmail, error: 'Enter a valid email address.' }
  }
  if (currentEmail && emailsEqual(normalizedEmail, currentEmail)) {
    return {
      valid: false,
      normalizedEmail,
      error: 'Enter an email address different from your current email.',
    }
  }
  return { valid: true, normalizedEmail, error: null }
}

export function normalizeOtp(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, '') : ''
}

export function validateOtp(value) {
  const token = normalizeOtp(value)
  if (!token) {
    return { valid: false, token, error: 'Enter the verification code from your email.' }
  }
  if (!DIGITS_PATTERN.test(token)) {
    return { valid: false, token, error: 'Verification codes contain numbers only.' }
  }
  if (token.length < OTP_MIN_LENGTH || token.length > OTP_MAX_LENGTH) {
    return {
      valid: false,
      token,
      error: `Enter the ${OTP_MAX_LENGTH}-digit code from your email.`,
    }
  }
  return { valid: true, token, error: null }
}

export function emailChangeErrorMessage(error) {
  const code = error?.code
  if (code && EMAIL_CHANGE_ERROR_MESSAGES[code]) {
    return EMAIL_CHANGE_ERROR_MESSAGES[code]
  }
  if (error?.status === 429) {
    return EMAIL_CHANGE_ERROR_MESSAGES.over_request_rate_limit
  }
  if (error?.name === 'AuthSessionMissingError') {
    return EMAIL_CHANGE_ERROR_MESSAGES.session_not_found
  }
  if (error?.name === 'AuthRetryableFetchError' || error?.name === 'TypeError') {
    return "Can't reach the server. Check your internet connection and try again."
  }
  const message = typeof error?.message === 'string' ? error.message.toLowerCase() : ''
  if (message.includes('already been registered') || message.includes('already exists')) {
    return EMAIL_CHANGE_ERROR_MESSAGES.email_exists
  }
  if (message.includes('expired')) {
    return EMAIL_CHANGE_ERROR_MESSAGES.token_expired
  }
  if (message.includes('invalid') && (message.includes('token') || message.includes('otp'))) {
    return EMAIL_CHANGE_ERROR_MESSAGES.otp_expired
  }
  return 'Something went wrong. Please try again.'
}

export function getEmailVerificationState(user) {
  const activeEmail = normalizeEmail(user?.email) || null
  const rawPending = normalizeEmail(user?.new_email)
  const pendingEmail = rawPending && !emailsEqual(rawPending, activeEmail) ? rawPending : null

  return {
    activeEmail,
    pendingEmail,
    isVerified: Boolean(user?.email_confirmed_at),
    emailChangeSentAt: user?.email_change_sent_at ?? null,
  }
}

export const EMAIL_CHANGE_DISMISS_KEY_PREFIX = 'careerpilot.emailChange.dismissed'

export function emailChangeDismissKey(userId, pendingEmail, sentAt) {
  const uid = normalizeEmail(userId) || String(userId || '')
  const email = normalizeEmail(pendingEmail).toLowerCase()
  const at = String(sentAt || '')
  if (!uid || !email) return null
  return `${EMAIL_CHANGE_DISMISS_KEY_PREFIX}:${uid}:${email}:${at}`
}

export function isEmailChangeDismissed(storage, userId, pendingEmail, sentAt) {
  const key = emailChangeDismissKey(userId, pendingEmail, sentAt)
  if (!key || !storage) return false
  try {
    return storage.getItem(key) === '1'
  } catch {
    return false
  }
}

export function dismissEmailChange(storage, userId, pendingEmail, sentAt) {
  const key = emailChangeDismissKey(userId, pendingEmail, sentAt)
  if (!key || !storage) return false
  try {
    storage.setItem(key, '1')
    return true
  } catch {
    return false
  }
}

export function clearDismissedEmailChange(storage, userId, pendingEmail, sentAt) {
  const key = emailChangeDismissKey(userId, pendingEmail, sentAt)
  if (!key || !storage) return
  try {
    storage.removeItem(key)
  } catch {
    // ignore
  }
}

export function classifyEmailChangeVerifyResult(result) {
  if (!result || result.error) {
    return { status: 'error', user: null, session: null, error: result?.error ?? new Error('Verification failed') }
  }

  const user = result.data?.user ?? null
  const session = result.data?.session ?? null

  // Supabase GoTrue returns HTTP 200 `{ msg, code }` (transformed to { user: null, session: null })
  // when only one of the two Secure Email Change confirmations has been completed.
  if (!user && !session) {
    return { status: 'partial', user: null, session: null, error: null }
  }

  // Defensive check: if new_email is still pending and differs from active email,
  // the email change has not completed yet.
  const state = getEmailVerificationState(user)
  if (state.pendingEmail) {
    return { status: 'partial', user, session, error: null }
  }

  if (session?.access_token && user?.email) {
    return { status: 'completed', user, session, error: null }
  }

  return { status: 'partial', user, session, error: null }
}

export async function runEmailChangeRequest({
  newEmail,
  currentEmail,
  requestEmailChange,
}) {
  const validation = validateNewEmail(newEmail, currentEmail)
  if (!validation.valid) {
    return { ok: false, validationError: validation.error, error: null, pendingEmail: null, user: null }
  }

  try {
    const result = await requestEmailChange(validation.normalizedEmail)
    if (result?.error) {
      return {
        ok: false,
        validationError: null,
        error: result.error,
        pendingEmail: null,
        user: null,
      }
    }

    const user = result?.data?.user ?? null
    const { pendingEmail } = getEmailVerificationState(user)

    return {
      ok: true,
      validationError: null,
      error: null,
      // Prefer Supabase's returned new_email; if absent, do not overwrite activeEmail.
      pendingEmail: pendingEmail ?? validation.normalizedEmail,
      returnedPendingEmail: pendingEmail,
      user,
    }
  } catch (error) {
    return { ok: false, validationError: null, error, pendingEmail: null, user: null }
  }
}

export async function runEmailChangeVerification({
  email,
  token,
  verifyEmailChangeOtp,
  refreshSession,
  refreshMe,
}) {
  const normalizedEmail = normalizeEmail(email)
  if (!normalizedEmail || !EMAIL_PATTERN.test(normalizedEmail)) {
    return {
      status: 'validation_error',
      validationError: 'The email address for this verification step is unavailable.',
      error: null,
      user: null,
      session: null,
    }
  }

  const otpCheck = validateOtp(token)
  if (!otpCheck.valid) {
    return {
      status: 'validation_error',
      validationError: otpCheck.error,
      error: null,
      user: null,
      session: null,
    }
  }

  let outcome
  try {
    const result = await verifyEmailChangeOtp({ email: normalizedEmail, token: otpCheck.token })
    outcome = classifyEmailChangeVerifyResult(result)
  } catch (error) {
    return {
      status: 'error',
      validationError: null,
      error,
      user: null,
      session: null,
    }
  }

  if (outcome.status === 'completed') {
    if (typeof refreshSession === 'function') {
      try {
        await refreshSession()
      } catch {
        // verifyOtp already persisted the updated session; do not mask completion.
      }
    }
    if (typeof refreshMe === 'function') {
      try {
        await refreshMe()
      } catch {
        // Callers can show the updated Supabase state and allow retrying /api/me.
      }
    }
  }

  return {
    ...outcome,
    validationError: null,
  }
}
