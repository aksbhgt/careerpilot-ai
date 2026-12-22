import assert from 'node:assert/strict'
import { test } from 'node:test'
import { celebrate } from '../src/lib/confetti.js'

test('celebrate fires a maroon/bone burst when allowed', async () => {
  const calls = []
  const scheduled = []
  const fakeConfetti = (opts) => calls.push(opts)
  const result = await celebrate({
    reducedMotion: false,
    load: async () => ({ default: fakeConfetti }),
    schedule: (fn, ms) => scheduled.push({ fn, ms }),
  })

  assert.deepEqual(result, { fired: true })
  assert.equal(calls.length, 2)
  assert.equal(scheduled.length, 1)
  assert.equal(scheduled[0].ms, 220)
  assert.deepEqual(calls[0].colors, ['#921830', '#e2677b', '#eee9e4', '#7a1023'])
  assert.equal(calls[0].zIndex, 9999)
  assert.equal(calls[0].disableForReducedMotion, true)
  assert.ok(calls.every((options) => options.useWorker === false))
  assert.equal(calls[1].origin.x, 0.9)

  // scheduled follow-up fires once
  scheduled[0].fn()
  assert.equal(calls.length, 3)
  assert.equal(calls[2].particleCount, 40)
})

test('celebrate does nothing when reduced motion is preferred', async () => {
  let loaded = false
  const result = await celebrate({
    reducedMotion: true,
    load: async () => {
      loaded = true
      return { default: () => {} }
    },
  })
  assert.deepEqual(result, { fired: false, reason: 'reduced_motion' })
  assert.equal(loaded, false)
})

test('celebrate swallows loader failures (decoration only)', async () => {
  const result = await celebrate({
    reducedMotion: false,
    load: async () => {
      throw new Error('boom')
    },
  })
  assert.deepEqual(result, { fired: false, reason: 'error' })
})

test('celebrate handles missing confetti export safely', async () => {
  const result = await celebrate({
    reducedMotion: false,
    load: async () => ({ default: null }),
  })
  assert.deepEqual(result, { fired: false, reason: 'missing' })
})
