import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  DUPLICATE_SIGNUP_MESSAGE,
  classifySignupResult,
  isObfuscatedExistingSignupUser,
  normalizeSignupOtp,
  runSignupOtpResend,
  runSignupOtpVerification,
  SIGNUP_OTP_LENGTH,
  SIGNUP_RESEND_COOLDOWN_SECONDS,
  secondsRemaining,
  signupOtpErrorMessage,
  validateSignupOtp,
} from '../src/lib/signupOtp.js'

test('validates six-digit numeric signup OTP', () => {
  assert.equal(SIGNUP_OTP_LENGTH, 6)
  assert.deepEqual(validateSignupOtp(''), { valid: false, token: '', error: 'Enter the 6-digit code from your email.' })
  assert.deepEqual(validateSignupOtp('12345'), {
    valid: false,
    token: '12345',
    error: 'Enter the 6-digit code from your email.',
  })
  assert.deepEqual(validateSignupOtp('1234567'), {
    valid: false,
    token: '1234567',
    error: 'Enter the 6-digit code from your email.',
  })
  assert.deepEqual(validateSignupOtp('12ab56'), {
    valid: false,
    token: '12ab56',
    error: 'Verification codes contain numbers only.',
  })
  assert.deepEqual(validateSignupOtp(' 12 34 56 '), { valid: true, token: '123456', error: null })
  assert.equal(normalizeSignupOtp(' 1 2 3 '), '123')
})

test('signup OTP verification succeeds and returns session', async () => {
  let called = null
  const outcome = await runSignupOtpVerification({
    email: ' person@example.com ',
    token: '123456',
    verifySignupOtp: async (args) => {
      called = args
      return { data: { user: { id: 'u1' }, session: { access_token: 'tok' } }, error: null }
    },
  })

  assert.deepEqual(called, { email: 'person@example.com', token: '123456' })
  assert.equal(outcome.status, 'verified')
  assert.equal(outcome.session.access_token, 'tok')
})

test('signup OTP verification handles invalid and expired codes safely', async () => {
  const invalid = await runSignupOtpVerification({
    email: 'person@example.com',
    token: '000000',
    verifySignupOtp: async () => ({
      data: { user: null, session: null },
      error: { code: 'invalid_otp', message: 'Token has expired or is invalid' },
    }),
  })
  assert.equal(invalid.status, 'error')
  assert.match(signupOtpErrorMessage(invalid.error), /invalid or has expired|incorrect/i)

  const expired = await runSignupOtpVerification({
    email: 'person@example.com',
    token: '000000',
    verifySignupOtp: async () => ({
      data: { user: null, session: null },
      error: { code: 'otp_expired', message: 'OTP has expired' },
    }),
  })
  assert.equal(expired.status, 'error')
  assert.match(signupOtpErrorMessage(expired.error), /expired/i)
})

test('signup OTP verification rejects malformed input before calling Supabase', async () => {
  let called = false
  const outcome = await runSignupOtpVerification({
    email: 'person@example.com',
    token: '12',
    verifySignupOtp: async () => {
      called = true
      return { data: {}, error: null }
    },
  })
  assert.equal(outcome.status, 'validation_error')
  assert.match(outcome.validationError, /6-digit/)
  assert.equal(called, false)
})

test('resend cooldown blocks resend until 60 seconds pass', async () => {
  const now = 1_000_000
  let calls = 0
  const resendSignupOtp = async () => {
    calls += 1
    return { data: {}, error: null }
  }

  const first = await runSignupOtpResend({ email: 'a@example.com', resendSignupOtp, nowMs: now })
  assert.equal(first.ok, true)
  assert.equal(first.nextAvailableAtMs, now + SIGNUP_RESEND_COOLDOWN_SECONDS * 1000)

  const blocked = await runSignupOtpResend({
    email: 'a@example.com',
    resendSignupOtp,
    nowMs: now + 10_000,
    lastSentAtMs: now,
  })
  assert.equal(blocked.ok, false)
  assert.equal(blocked.error.code, 'cooldown_active')
  assert.equal(blocked.error.remainingSeconds, 50)
  assert.equal(calls, 1)

  const allowed = await runSignupOtpResend({
    email: 'a@example.com',
    resendSignupOtp,
    nowMs: now + 60_000,
    lastSentAtMs: now,
  })
  assert.equal(allowed.ok, true)
  assert.equal(calls, 2)
})

test('resend surfaces rate limit errors and applies cooldown', async () => {
  const now = 5_000
  const outcome = await runSignupOtpResend({
    email: 'a@example.com',
    nowMs: now,
    resendSignupOtp: async () => ({
      data: null,
      error: { code: 'over_email_send_rate_limit', message: 'rate limit' },
    }),
  })

  assert.equal(outcome.ok, false)
  assert.match(signupOtpErrorMessage(outcome.error), /too many emails/i)
  assert.equal(outcome.nextAvailableAtMs, now + SIGNUP_RESEND_COOLDOWN_SECONDS * 1000)
})

test('secondsRemaining clamps to zero', () => {
  assert.equal(secondsRemaining(10_000, 9_000), 1)
  assert.equal(secondsRemaining(10_000, 10_000), 0)
  assert.equal(secondsRemaining(10_000, 12_000), 0)
})

test('classifies normal signup response with non-empty identities as OTP flow', () => {
  const outcome = classifySignupResult({
    data: {
      user: { id: 'u1', identities: [{ id: 'i1' }] },
      session: null,
    },
    error: null,
  })
  assert.equal(outcome.status, 'ok')
})

test('detects obfuscated existing-user signup only when identities array is explicitly empty', () => {
  assert.equal(isObfuscatedExistingSignupUser({ identities: [] }), true)
  assert.equal(isObfuscatedExistingSignupUser({ identities: [{ id: 'i1' }] }), false)
  assert.equal(isObfuscatedExistingSignupUser({}), false)
  assert.equal(isObfuscatedExistingSignupUser(null), false)

  const outcome = classifySignupResult({
    data: { user: { id: 'u1', identities: [] }, session: null },
    error: null,
  })
  assert.equal(outcome.status, 'existing_user_obfuscated')
  assert.equal(DUPLICATE_SIGNUP_MESSAGE.includes('log in'), true)
})

test('does not treat real signup errors as obfuscated existing-user success', () => {
  const outcome = classifySignupResult({
    data: { user: null, session: null },
    error: { code: 'over_email_send_rate_limit', message: 'rate limit' },
  })
  assert.equal(outcome.status, 'error')
  assert.match(signupOtpErrorMessage(outcome.error), /too many emails/i)
})
