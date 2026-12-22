import assert from 'node:assert/strict'
import { test } from 'node:test'
import { celebrate } from '../src/lib/confetti.js'

function makeDoc() {
  const appended = []
  const body = {
    appendChild(node) {
      appended.push(node)
      node.parentNode = body
    },
  }
  const doc = {
    body,
    createElement(tag) {
      return {
        tagName: tag.toUpperCase(),
        style: {},
        parentNode: null,
        remove() {
          this.removed = true
          this.parentNode = null
        },
      }
    },
  }
  return { doc, appended }
}

test('celebrate creates a no-worker canvas instance and fires all bursts', async () => {
  const { doc, appended } = makeDoc()
  const calls = []
  const scheduled = []
  let resetCount = 0

  const instance = (opts) => {
    calls.push(opts)
    return Promise.resolve()
  }
  instance.reset = () => {
    resetCount += 1
  }

  let createArgs
  const load = async () => ({
    create(canvas, options) {
      createArgs = { canvas, options }
      return instance
    },
  })

  const resultPromise = celebrate({
    reducedMotion: false,
    load,
    doc,
    schedule: (fn, ms) => scheduled.push({ fn, ms }),
  })

  // allow the lazy import/create path to run
  await Promise.resolve()
  await Promise.resolve()

  assert.equal(appended.length, 1)
  const canvas = appended[0]
  assert.equal(canvas.tagName, 'CANVAS')
  assert.equal(canvas.style.position, 'fixed')
  assert.equal(canvas.style.inset, '0')
  assert.equal(canvas.style.width, '100%')
  assert.equal(canvas.style.height, '100%')
  assert.equal(canvas.style.pointerEvents, 'none')
  assert.equal(canvas.style.zIndex, '9999')

  assert.ok(createArgs)
  assert.equal(createArgs.canvas, canvas)
  assert.equal(createArgs.options.resize, true)
  assert.equal(createArgs.options.useWorker, false)
  assert.equal(createArgs.options.disableForReducedMotion, true)

  // first two bursts fire immediately
  assert.equal(calls.length, 2)
  assert.deepEqual(calls[0].colors, ['#921830', '#e2677b', '#eee9e4', '#7a1023'])
  assert.equal(calls[0].particleCount, 55)
  assert.equal(calls[0].angle, 60)
  assert.equal(calls[0].origin.x, 0.1)
  assert.equal(calls[1].angle, 120)
  assert.equal(calls[1].origin.x, 0.9)
  assert.equal(scheduled.length, 1)
  assert.equal(scheduled[0].ms, 220)

  // run scheduled third burst and finish
  scheduled[0].fn()
  const result = await resultPromise

  assert.deepEqual(result, { fired: true })
  assert.equal(calls.length, 3)
  assert.equal(calls[2].particleCount, 40)
  assert.equal(calls[2].spread, 100)
  assert.deepEqual(calls[2].origin, { y: 0.6 })
  assert.equal(resetCount, 1)
  assert.equal(canvas.removed, true)
})

test('celebrate does nothing when reduced motion is preferred', async () => {
  let loaded = false
  const result = await celebrate({
    reducedMotion: true,
    load: async () => {
      loaded = true
      return { create: () => () => {} }
    },
    doc: makeDoc().doc,
  })
  assert.deepEqual(result, { fired: false, reason: 'reduced_motion' })
  assert.equal(loaded, false)
})

test('celebrate cleans up canvas and resets instance on failure', async () => {
  const { doc, appended } = makeDoc()
  let resetCount = 0
  const instance = () => {
    throw new Error('boom')
  }
  instance.reset = () => {
    resetCount += 1
  }

  const result = await celebrate({
    reducedMotion: false,
    load: async () => ({ create: () => instance }),
    doc,
    schedule: (fn) => fn(),
  })

  assert.deepEqual(result, { fired: false, reason: 'error' })
  assert.equal(resetCount, 1)
  assert.equal(appended[0].removed, true)
})

test('celebrate handles missing create() export safely', async () => {
  const { doc, appended } = makeDoc()
  const result = await celebrate({
    reducedMotion: false,
    load: async () => ({ default: {} }),
    doc,
  })
  assert.deepEqual(result, { fired: false, reason: 'missing_create' })
  assert.equal(appended.length, 0)
})

test('celebrate rejects/cleans up when the third burst animation fails', async () => {
  const { doc, appended } = makeDoc()
  const calls = []
  const scheduled = []
  let resetCount = 0

  const instance = (opts) => {
    calls.push(opts)
    if (calls.length === 3) return Promise.reject(new Error('third burst failed'))
    return Promise.resolve()
  }
  instance.reset = () => {
    resetCount += 1
  }

  const resultPromise = celebrate({
    reducedMotion: false,
    load: async () => ({ create: () => instance }),
    doc,
    schedule: (fn, ms) => scheduled.push({ fn, ms }),
  })

  await Promise.resolve()
  await Promise.resolve()

  assert.equal(calls.length, 2)
  assert.equal(scheduled.length, 1)

  // Trigger third burst; its rejection must be handled and cause cleanup.
  scheduled[0].fn()
  const result = await resultPromise

  assert.deepEqual(result, { fired: false, reason: 'error' })
  assert.equal(calls.length, 3)
  assert.equal(resetCount, 1)
  assert.equal(appended[0].removed, true)
})
