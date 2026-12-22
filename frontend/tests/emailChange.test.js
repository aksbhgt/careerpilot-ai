import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  classifyEmailChangeVerifyResult,
  clearDismissedEmailChange,
  dismissEmailChange,
  emailChangeErrorMessage,
  emailChangeDismissKey,
  getEmailVerificationState,
  isEmailChangeDismissed,
  normalizeOtp,
  runEmailChangeRequest,
  runEmailChangeVerification,
  validateNewEmail,
  validateOtp,
} from '../src/lib/emailChange.js'

test('validates new email addresses and rejects blank, malformed, or unchanged emails', () => {
  assert.equal(validateNewEmail('', 'old@example.com').valid, false)
  assert.equal(validateNewEmail('   ', 'old@example.com').valid, false)
  assert.equal(validateNewEmail('not-an-email', 'old@example.com').valid, false)
  assert.equal(validateNewEmail(`${'a'.repeat(246)}@example.com`, 'old@example.com').valid, false)
  assert.equal(validateNewEmail('OLD@example.com', 'old@example.com').valid, false)

  assert.deepEqual(validateNewEmail('  new@example.com  ', 'old@example.com'), {
    valid: true,
    normalizedEmail: 'new@example.com',
    error: null,
  })
})

test('normalizes and validates exactly 6-digit numeric OTP codes', () => {
  assert.equal(normalizeOtp(' 123 456 '), '123456')
  assert.equal(validateOtp('').valid, false)
  assert.equal(validateOtp('12345').valid, false)
  assert.equal(validateOtp('1234567').valid, false)
  assert.equal(validateOtp('12ab56').valid, false)
  assert.deepEqual(validateOtp(' 123456 '), { valid: true, token: '123456', error: null })
  assert.deepEqual(validateOtp('123 456'), { valid: true, token: '123456', error: null })
})

test('maps invalid, expired, duplicate, rate-limit, and network errors safely', () => {
  assert.match(emailChangeErrorMessage({ code: 'otp_expired' }), /invalid or has expired/i)
  assert.match(emailChangeErrorMessage({ code: 'token_expired' }), /expired/i)
  assert.match(emailChangeErrorMessage({ code: 'email_exists' }), /already associated/i)
  assert.match(emailChangeErrorMessage({ code: 'user_already_exists' }), /already associated/i)
  assert.match(emailChangeErrorMessage({ code: 'over_email_send_rate_limit' }), /too many emails/i)
  assert.match(emailChangeErrorMessage({ status: 429 }), /too many attempts/i)
  assert.match(emailChangeErrorMessage({ name: 'AuthSessionMissingError' }), /session has expired/i)
  assert.match(emailChangeErrorMessage({ name: 'AuthRetryableFetchError' }), /internet connection/i)
  assert.match(emailChangeErrorMessage(new TypeError('Failed to fetch')), /internet connection/i)
  assert.equal(
    emailChangeErrorMessage(new Error('sensitive internal stack')),
    'Something went wrong. Please try again.',
  )
})

test('derives verification status from Supabase user without replacing active email with pending email', () => {
  const state = getEmailVerificationState({
    email: 'old@example.com',
    new_email: 'new@example.com',
    email_confirmed_at: '2026-12-01T10:00:00Z',
    email_change_sent_at: '2026-12-21T10:00:00Z',
  })

  assert.deepEqual(state, {
    activeEmail: 'old@example.com',
    pendingEmail: 'new@example.com',
    isVerified: true,
    emailChangeSentAt: '2026-12-21T10:00:00Z',
  })

  assert.deepEqual(
    getEmailVerificationState({
      email: 'same@example.com',
      new_email: 'SAME@example.com',
      email_confirmed_at: null,
    }),
    {
      activeEmail: 'same@example.com',
      pendingEmail: null,
      isVerified: false,
      emailChangeSentAt: null,
    },
  )
})

test('requests email change without calling Supabase for invalid input or replacing active email', async () => {
  let calledWith = null
  const invalid = await runEmailChangeRequest({
    newEmail: 'old@example.com',
    currentEmail: 'old@example.com',
    requestEmailChange: async (email) => {
      calledWith = email
      return { data: { user: null }, error: null }
    },
  })

  assert.equal(invalid.ok, false)
  assert.ok(invalid.validationError)
  assert.equal(calledWith, null)

  const ok = await runEmailChangeRequest({
    newEmail: '  new@example.com ',
    currentEmail: 'old@example.com',
    requestEmailChange: async (email) => {
      calledWith = email
      return {
        data: {
          user: {
            id: 'user-1',
            email: 'old@example.com',
            new_email: 'new@example.com',
            email_confirmed_at: '2026-12-01T10:00:00Z',
          },
        },
        error: null,
      }
    },
  })

  assert.equal(calledWith, 'new@example.com')
  assert.equal(ok.ok, true)
  assert.equal(ok.returnedPendingEmail, 'new@example.com')
  assert.equal(ok.user.email, 'old@example.com')
})

test('handles duplicate email errors when requesting an email change', async () => {
  const result = await runEmailChangeRequest({
    newEmail: 'taken@example.com',
    currentEmail: 'old@example.com',
    requestEmailChange: async () => ({
      data: { user: null },
      error: { code: 'email_exists', message: 'A user with this email address has already been registered' },
    }),
  })

  assert.equal(result.ok, false)
  assert.equal(result.returnedPendingEmail, undefined)
  assert.match(emailChangeErrorMessage(result.error), /already associated/i)
})

test('classifies partial Secure Email Change confirmation without updating session or /api/me', async () => {
  assert.equal(
    classifyEmailChangeVerifyResult({ data: { user: null, session: null }, error: null }).status,
    'partial',
  )
  assert.equal(
    classifyEmailChangeVerifyResult({
      data: {
        user: { id: 'user-1', email: 'old@example.com', new_email: 'new@example.com' },
        session: { access_token: 'tok-old' },
      },
      error: null,
    }).status,
    'partial',
  )

  let verifyArgs = null
  let refreshedSession = false
  let refreshedMe = false

  const outcome = await runEmailChangeVerification({
    email: 'old@example.com',
    token: '123 456',
    verifyEmailChangeOtp: async (args) => {
      verifyArgs = args
      return { data: { user: null, session: null }, error: null }
    },
    refreshSession: async () => {
      refreshedSession = true
    },
    refreshMe: async () => {
      refreshedMe = true
    },
  })

  assert.deepEqual(verifyArgs, { email: 'old@example.com', token: '123456' })
  assert.equal(outcome.status, 'partial')
  assert.equal(refreshedSession, false)
  assert.equal(refreshedMe, false)
})

test('completes second OTP confirmation and refreshes session and /api/me for account and sidebar', async () => {
  const calls = []
  let activeEmailInAccount = 'old@example.com'

  const outcome = await runEmailChangeVerification({
    email: 'new@example.com',
    token: '876543',
    verifyEmailChangeOtp: async (args) => {
      calls.push(['verify', args.email, args.token])
      return {
        data: {
          user: {
            id: 'user-1',
            email: 'new@example.com',
            email_confirmed_at: '2026-12-21T14:30:00Z',
          },
          session: { access_token: 'fresh-jwt' },
        },
        error: null,
      }
    },
    refreshSession: async () => {
      calls.push(['refreshSession'])
    },
    refreshMe: async () => {
      calls.push(['refreshMe'])
      activeEmailInAccount = 'new@example.com'
      return { ok: true, me: { id: 'user-1', email: 'new@example.com' } }
    },
  })

  assert.equal(outcome.status, 'completed')
  assert.deepEqual(calls, [
    ['verify', 'new@example.com', '876543'],
    ['refreshSession'],
    ['refreshMe'],
  ])
  assert.equal(activeEmailInAccount, 'new@example.com')
})

test('handles invalid and expired OTPs without refreshing session or /api/me', async () => {
  let refreshedSession = false
  let refreshedMe = false

  const outcome = await runEmailChangeVerification({
    email: 'new@example.com',
    token: '111122',
    verifyEmailChangeOtp: async () => ({
      data: { user: null, session: null },
      error: { code: 'otp_expired', message: 'Token has expired or is invalid' },
    }),
    refreshSession: async () => {
      refreshedSession = true
    },
    refreshMe: async () => {
      refreshedMe = true
    },
  })

  assert.equal(outcome.status, 'error')
  assert.equal(refreshedSession, false)
  assert.equal(refreshedMe, false)
  assert.match(emailChangeErrorMessage(outcome.error), /invalid or has expired/i)
})

test('does not mask a completed OTP verification if refreshSession fails transiently', async () => {
  let refreshedMe = false

  const outcome = await runEmailChangeVerification({
    email: 'new@example.com',
    token: '876543',
    verifyEmailChangeOtp: async () => ({
      data: {
        user: { id: 'user-1', email: 'new@example.com', email_confirmed_at: '2026-12-21T14:30:00Z' },
        session: { access_token: 'fresh-jwt' },
      },
      error: null,
    }),
    refreshSession: async () => {
      throw new Error('temporary network blip')
    },
    refreshMe: async () => {
      refreshedMe = true
      return { ok: true, me: { id: 'user-1', email: 'new@example.com' } }
    },
  })

  assert.equal(outcome.status, 'completed')
  assert.equal(refreshedMe, true)
})


test('dismissed pending email change is local-only and scoped to user+pending email+request time', () => {
  const store = new Map()
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)) },
    removeItem: (k) => { store.delete(k) },
  }
  const key = emailChangeDismissKey('user-1', 'new@example.com', '2026-12-21T10:00:00Z')
  assert.equal(Boolean(key), true)
  assert.equal(isEmailChangeDismissed(storage, 'user-1', 'new@example.com', '2026-12-21T10:00:00Z'), false)
  assert.equal(dismissEmailChange(storage, 'user-1', 'new@example.com', '2026-12-21T10:00:00Z'), true)
  assert.equal(isEmailChangeDismissed(storage, 'user-1', 'new@example.com', '2026-12-21T10:00:00Z'), true)
  // Different pending request (timestamp/email/user) is not dismissed.
  assert.equal(isEmailChangeDismissed(storage, 'user-1', 'new@example.com', '2026-12-22T10:00:00Z'), false)
  assert.equal(isEmailChangeDismissed(storage, 'user-1', 'other@example.com', '2026-12-21T10:00:00Z'), false)
  assert.equal(isEmailChangeDismissed(storage, 'user-2', 'new@example.com', '2026-12-21T10:00:00Z'), false)
  clearDismissedEmailChange(storage, 'user-1', 'new@example.com', '2026-12-21T10:00:00Z')
  assert.equal(isEmailChangeDismissed(storage, 'user-1', 'new@example.com', '2026-12-21T10:00:00Z'), false)
})
