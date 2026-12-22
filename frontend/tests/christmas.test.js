import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  CHRISTMAS_DEFAULT_VOLUME,
  CHRISTMAS_END_MS,
  CHRISTMAS_START_MS,
  createChristmasAudioController,
  getSnowflakeCount,
  isChristmasActive,
  shouldShowSnow,
} from '../src/lib/christmas.js'

function fakeAudio({ failPlay = false, failCode = null } = {}) {
  const listeners = new Map()
  return {
    volume: 1,
    muted: false,
    loop: false,
    paused: true,
    error: failCode ? { code: failCode } : null,
    playCalls: 0,
    pauseCalls: 0,
    addEventListener(type, fn) { listeners.set(type, fn) },
    removeEventListener(type) { listeners.delete(type) },
    emit(type) { listeners.get(type)?.() },
    async play() {
      this.playCalls += 1
      if (failPlay) {
        const err = new Error('play failed')
        throw err
      }
      this.paused = false
    },
    pause() {
      this.pauseCalls += 1
      this.paused = true
    },
  }
}

test('Christmas theme is active during configured IST window and expires automatically', () => {
  assert.equal(isChristmasActive(new Date(CHRISTMAS_START_MS - 1)), false)
  assert.equal(isChristmasActive(new Date(CHRISTMAS_START_MS)), true)
  assert.equal(isChristmasActive(new Date('2026-12-25T10:00:00.000Z')), true) // during window
  assert.equal(isChristmasActive(new Date(CHRISTMAS_END_MS - 1)), true)
  assert.equal(isChristmasActive(new Date(CHRISTMAS_END_MS)), false) // exclusive end
  assert.equal(isChristmasActive(new Date('2027-01-05T00:00:00.000Z')), false)
})

test('audio is OFF by default and only starts after explicit play interaction', async () => {
  const audio = fakeAudio()
  const c = createChristmasAudioController(audio)
  const initial = c.getState()
  assert.equal(initial.playing, false)
  assert.equal(initial.userEnabled, false)
  assert.equal(initial.muted, false)
  assert.equal(initial.volume, CHRISTMAS_DEFAULT_VOLUME)
  assert.equal(audio.playCalls, 0)
  assert.equal(audio.loop, true)

  const played = await c.togglePlay() // explicit user interaction
  assert.equal(played.playing, true)
  assert.equal(played.userEnabled, true)
  assert.equal(audio.playCalls, 1)
})

test('audio controls support play/pause and mute', async () => {
  const audio = fakeAudio()
  const c = createChristmasAudioController(audio)

  await c.togglePlay()
  assert.equal(c.getState().playing, true)

  const paused = await c.togglePlay()
  assert.equal(paused.playing, false)
  assert.equal(paused.userEnabled, false)

  const muted = c.toggleMute()
  assert.equal(muted.muted, true)
  assert.equal(audio.muted, true)
  const unmuted = c.toggleMute()
  assert.equal(unmuted.muted, false)
})

test('missing/broken audio is handled gracefully', async () => {
  const audio = fakeAudio({ failPlay: true, failCode: 4 })
  const c = createChristmasAudioController(audio)
  const state = await c.togglePlay()
  assert.equal(state.playing, false)
  assert.equal(state.available, false)
  assert.equal(state.unavailable, true)
  assert.match(state.error || '', /.+/)

  // further toggles do nothing unsafe
  const after = await c.togglePlay()
  assert.equal(after.unavailable, true)
})

test('reduced-motion disables falling snow', () => {
  assert.equal(shouldShowSnow({ active: true, reducedMotion: true }), false)
  assert.equal(shouldShowSnow({ active: true, reducedMotion: false }), true)
  assert.equal(shouldShowSnow({ active: false, reducedMotion: false }), false)
  assert.equal(getSnowflakeCount({ reducedMotion: true, isMobile: false }), 0)
  assert.equal(getSnowflakeCount({ reducedMotion: false, isMobile: true }), 18)
  assert.equal(getSnowflakeCount({ reducedMotion: false, isMobile: false }), 34)
})

test('music pauses when hidden and resumes only if user enabled it', async () => {
  const audio = fakeAudio()
  const c = createChristmasAudioController(audio)

  // Hidden while not playing -> no play attempt.
  c.handleVisibilityChange(true)
  assert.equal(audio.playCalls, 0)

  await c.togglePlay()
  assert.equal(audio.playCalls, 1)
  c.handleVisibilityChange(true) // tab hidden pauses
  assert.equal(audio.paused, true)

  await c.handleVisibilityChange(false) // visible resumes because user enabled
  assert.equal(audio.playCalls, 2)
  assert.equal(audio.paused, false)

  await c.togglePlay() // user pauses explicitly
  assert.equal(c.getState().userEnabled, false)
  await c.handleVisibilityChange(false)
  assert.equal(audio.playCalls, 2) // no resume after explicit pause
})
