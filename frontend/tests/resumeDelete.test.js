import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runResumeDeleteOnce } from '../src/lib/resumeDelete.js'

test('does not start a second delete while the first request is pending', async () => {
  const lock = { current: false }
  let resolveFirst
  let calls = 0
  const first = runResumeDeleteOnce(
    lock,
    () =>
      new Promise((resolve) => {
        calls += 1
        resolveFirst = resolve
      }),
  )

  assert.ok(first)
  assert.equal(runResumeDeleteOnce(lock, () => calls++), null)
  await Promise.resolve()
  assert.equal(calls, 1)

  resolveFirst()
  await first
  assert.equal(lock.current, false)
})

test('releases the delete lock and propagates failed requests', async () => {
  const lock = { current: false }
  const failure = new Error('delete failed')

  await assert.rejects(runResumeDeleteOnce(lock, () => Promise.reject(failure)), (error) => error === failure)
  assert.equal(lock.current, false)
})
