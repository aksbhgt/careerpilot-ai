import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  COLD_START_RETRY_MAX_MS,
  isColdStartRetryableError,
  nextColdStartDelayMs,
  shouldContinueColdStartRetry,
  sleep,
} from '../src/lib/coldStartRetry.js'

test('retries temporary network/availability failures only', () => {
  assert.equal(isColdStartRetryableError({ status: 0, code: 'network_error' }), true)
  assert.equal(isColdStartRetryableError({ status: 0, code: 'timeout' }), true)
  for (const status of [502, 503, 504]) {
    assert.equal(isColdStartRetryableError({ status, code: 'server_error' }), true)
  }
})

test('does not retry permanent client/auth errors', () => {
  for (const status of [400, 401, 403, 404]) {
    assert.equal(isColdStartRetryableError({ status, code: 'x' }), false)
  }
  assert.equal(isColdStartRetryableError({ status: 500, code: 'server_error' }), false)
  assert.equal(isColdStartRetryableError(null), false)
})

test('backs off exponentially and caps delay', () => {
  assert.equal(nextColdStartDelayMs(0), 1000)
  assert.equal(nextColdStartDelayMs(1000), 2000)
  assert.equal(nextColdStartDelayMs(2000), 4000)
  assert.equal(nextColdStartDelayMs(4000), 5000)
  assert.equal(nextColdStartDelayMs(5000), 5000)
})

test('stops retry window after max duration', () => {
  const startedAt = 1_000
  assert.equal(shouldContinueColdStartRetry({ startedAt, now: 1_000 + COLD_START_RETRY_MAX_MS - 1 }), true)
  assert.equal(shouldContinueColdStartRetry({ startedAt, now: 1_000 + COLD_START_RETRY_MAX_MS }), false)
  assert.equal(shouldContinueColdStartRetry({ startedAt, now: 1_000 + COLD_START_RETRY_MAX_MS + 1 }), false)
})

test('sleep rejects when aborted', async () => {
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(() => sleep(1000, controller.signal), (error) => error?.name === 'AbortError')
})
