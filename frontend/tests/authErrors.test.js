import assert from 'node:assert/strict'
import { test } from 'node:test'
import { authErrorMessage } from '../src/lib/authErrors.js'

test('maps known authentication errors to safe messages', () => {
  assert.equal(authErrorMessage({ code: 'invalid_credentials' }), 'Email or password is incorrect.')
  assert.equal(
    authErrorMessage({ code: 'email_not_confirmed' }),
    'Confirm your email first. Enter the 6-digit code from your signup email, or resend a new code.',
  )
})

test('maps retryable and network errors without exposing exception details', () => {
  const expected = "Can't reach the server. Check your internet connection and try again."
  assert.equal(authErrorMessage({ name: 'AuthRetryableFetchError', message: 'private detail' }), expected)
  assert.equal(authErrorMessage(new TypeError('private network detail')), expected)
})

test('maps expired recovery sessions and unknown errors safely', () => {
  assert.match(authErrorMessage({ name: 'AuthSessionMissingError' }), /reset link has expired/i)
  assert.match(authErrorMessage({ code: 'otp_expired' }), /invalid or has expired/i)
  assert.match(authErrorMessage({ code: 'email_exists' }), /already associated/i)
  assert.equal(authErrorMessage(new Error('sensitive internal detail')), 'Something went wrong. Please try again.')
})
