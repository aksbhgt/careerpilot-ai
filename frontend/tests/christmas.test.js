import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  CHRISTMAS_DEFAULT_VOLUME,
  CHRISTMAS_END_MS,
  CHRISTMAS_START_MS,
  SNOW_END_MS,
  createChristmasAudioController,
  getSnowflakeCount,
  isChristmasActive,
  isChristmasThemeActive,
  isSnowActive,
  shouldShowChristmasDecorations,
  shouldShowSnow,
} from '../src/lib/christmas.js'

function fakeAudio({ failPlay = false, failCode = null } = {}) {
  return {
    volume: 1,
    muted: false,
    loop: false,
    paused: true,
    error: failCode ? { code: failCode } : null,
    playCalls: 0,
    pauseCalls: 0,
    async play() {
      this.playCalls += 1
      if (failPlay) throw new Error('play failed')
      this.paused = false
    },
    pause() {
      this.pauseCalls += 1
      this.paused = true
    },
  }
}

test('Christmas theme/decorations/music window expires at Jan 2 00:00 IST (exclusive)', () => {
  assert.equal(isChristmasThemeActive(new Date(CHRISTMAS_START_MS - 1)), false)
  assert.equal(isChristmasThemeActive(new Date(CHRISTMAS_START_MS)), true) // 2026-12-22 00:00 IST
  assert.equal(isChristmasActive(new Date(CHRISTMAS_START_MS)), true) // alias
  assert.equal(isChristmasThemeActive(new Date('2026-12-25T10:00:00.000Z')), true)
  // 2027-01-01 23:59:59 IST is still active
  assert.equal(isChristmasThemeActive(new Date(Date.parse('2027-01-01T18:29:59.000Z'))), true)
  assert.equal(isChristmasThemeActive(new Date(CHRISTMAS_END_MS - 1)), true)
  // 2027-01-02 00:00:00 IST is exclusive end
  assert.equal(isChristmasThemeActive(new Date(CHRISTMAS_END_MS)), false)
  assert.equal(isChristmasThemeActive(new Date('2027-01-05T00:00:00.000Z')), false)
})

test('Snowfall remains active until Feb 2 00:00 IST (exclusive) while theme stops earlier', () => {
  assert.equal(isSnowActive(new Date(CHRISTMAS_START_MS - 1)), false)
  assert.equal(isSnowActive(new Date(CHRISTMAS_START_MS)), true)
  // After Christmas theme ends, snow continues.
  assert.equal(isChristmasThemeActive(new Date(CHRISTMAS_END_MS)), false)
  assert.equal(isSnowActive(new Date(CHRISTMAS_END_MS)), true)
  assert.equal(isSnowActive(new Date('2027-01-15T12:00:00.000Z')), true)
  // Feb 1 2027 IST inclusive (last moment before Feb 2 00:00 IST)
  assert.equal(isSnowActive(new Date(Date.parse('2027-02-01T18:29:59.000Z'))), true)
  assert.equal(isSnowActive(new Date(SNOW_END_MS - 1)), true)
  // Feb 2 2027 00:00 IST exclusive
  assert.equal(isSnowActive(new Date(SNOW_END_MS)), false)
  assert.equal(isSnowActive(new Date('2027-02-02T00:00:00.000Z')), false)
})

test('audio does not autoplay; it starts on first genuine interaction', async () => {
  const audio = fakeAudio()
  const c = createChristmasAudioController(audio)
  const initial = c.getState()
  assert.equal(initial.playing, false)
  assert.equal(initial.hasStarted, false)
  assert.equal(initial.userEnabled, false)
  assert.equal(audio.playCalls, 0)
  assert.equal(audio.loop, true)
  assert.equal(initial.volume, CHRISTMAS_DEFAULT_VOLUME)

  const started = await c.startFromInteraction() // first genuine interaction
  assert.equal(started.playing, true)
  assert.equal(started.hasStarted, true)
  assert.equal(started.userEnabled, true)
  assert.equal(audio.playCalls, 1)

  // Subsequent interaction does not restart unnecessarily when already playing.
  await c.startFromInteraction()
  assert.equal(audio.playCalls, 1)
})

test('mute/unmute control works and can start audio on user interaction', async () => {
  const audio = fakeAudio()
  const c = createChristmasAudioController(audio)

  // Unmuting before start counts as genuine interaction and starts playback.
  const unmutedStart = await c.toggleMute() // was unmuted -> becomes muted
  assert.equal(unmutedStart.muted, true)
  assert.equal(audio.playCalls, 0) // muted before start: no forced play

  const started = await c.toggleMute() // unmute -> should start
  assert.equal(started.muted, false)
  assert.equal(started.playing, true)
  assert.equal(audio.playCalls, 1)

  const muted = await c.toggleMute()
  assert.equal(muted.muted, true)
  assert.equal(muted.playing, true) // still playing, just muted
})

test('missing/broken audio is handled gracefully', async () => {
  const audio = fakeAudio({ failPlay: true, failCode: 4 })
  const c = createChristmasAudioController(audio)
  const state = await c.startFromInteraction()
  assert.equal(state.playing, false)
  assert.equal(state.available, false)
  assert.equal(state.unavailable, true)
  assert.match(state.error || '', /.+/)

  const after = await c.toggleMute()
  assert.equal(after.unavailable, true)
  assert.equal(audio.playCalls, 1)
})

test('reduced-motion disables falling snow', () => {
  assert.equal(shouldShowSnow({ active: true, reducedMotion: true }), false)
  assert.equal(shouldShowSnow({ active: true, reducedMotion: false }), true)
  assert.equal(shouldShowSnow({ active: false, reducedMotion: false }), false)
  assert.equal(getSnowflakeCount({ reducedMotion: true, isMobile: false }), 0)
  assert.equal(getSnowflakeCount({ reducedMotion: false, isMobile: true }), 18)
  assert.equal(getSnowflakeCount({ reducedMotion: false, isMobile: false }), 34)
})

test('extra page decorations show only on landing and dashboard routes', () => {
  assert.equal(shouldShowChristmasDecorations('/'), true)
  assert.equal(shouldShowChristmasDecorations('/dashboard'), true)
  assert.equal(shouldShowChristmasDecorations('/dashboard/resume'), true)
  assert.equal(shouldShowChristmasDecorations('/dashboard/interview'), true)
  assert.equal(shouldShowChristmasDecorations('/dashboard/account'), true)
  assert.equal(shouldShowChristmasDecorations('/login'), false)
  assert.equal(shouldShowChristmasDecorations('/signup'), false)
  assert.equal(shouldShowChristmasDecorations('/privacy-policy'), false)
  assert.equal(shouldShowChristmasDecorations('/terms-of-service'), false)
})

test('music pauses when hidden and resumes only after it was started by interaction', async () => {
  const audio = fakeAudio()
  const c = createChristmasAudioController(audio)

  c.handleVisibilityChange(true)
  assert.equal(audio.playCalls, 0)

  await c.startFromInteraction()
  assert.equal(audio.playCalls, 1)
  c.handleVisibilityChange(true)
  assert.equal(audio.paused, true)

  await c.handleVisibilityChange(false)
  assert.equal(audio.playCalls, 2)
  assert.equal(audio.paused, false)
})
