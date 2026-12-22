// Temporary Christmas experience window (Asia/Kolkata / IST, UTC+05:30, no DST).
// Start: 2026-12-22 00:00:00 IST (inclusive)
// Christmas decorations/music end: 2027-01-02 00:00:00 IST (exclusive) (Jan 1 inclusive)
// Snowfall end: 2027-02-02 00:00:00 IST (exclusive) (Feb 1 inclusive)
export const CHRISTMAS_START_MS = Date.parse('2026-12-21T18:30:00.000Z')
export const CHRISTMAS_END_MS = Date.parse('2027-01-01T18:30:00.000Z')
export const SNOW_END_MS = Date.parse('2027-02-01T18:30:00.000Z')

export const CHRISTMAS_AUDIO_SRC = '/audio/christmas-silent-night.mp3'
export const CHRISTMAS_DEFAULT_VOLUME = 0.12

export function isChristmasThemeActive(now = new Date()) {
  const ms = now instanceof Date ? now.getTime() : Number(now)
  if (!Number.isFinite(ms)) return false
  return ms >= CHRISTMAS_START_MS && ms < CHRISTMAS_END_MS
}

// Snowfall is extended beyond Christmas theme/music.
export function isSnowActive(now = new Date()) {
  const ms = now instanceof Date ? now.getTime() : Number(now)
  if (!Number.isFinite(ms)) return false
  return ms >= CHRISTMAS_START_MS && ms < SNOW_END_MS
}

// Backward-compatible alias for existing theme/audio/decoration checks.
export function isChristmasActive(now = new Date()) {
  return isChristmasThemeActive(now)
}

export function shouldShowSnow({ active, reducedMotion }) {
  return Boolean(active) && !reducedMotion
}

export function getSnowflakeCount({ reducedMotion, isMobile }) {
  if (reducedMotion) return 0
  return isMobile ? 18 : 34
}

// Decorations are limited to landing + dashboard routes.
export function shouldShowChristmasDecorations(pathname = '/') {
  if (typeof pathname !== 'string') return false
  if (pathname === '/') return true
  return pathname === '/dashboard' || pathname.startsWith('/dashboard/')
}

// Small testable controller for background music. Accepts an audio-like object:
// { volume, muted, loop, paused, error, play(), pause(), addEventListener(), removeEventListener() }
export function createChristmasAudioController(audio, { defaultVolume = CHRISTMAS_DEFAULT_VOLUME } = {}) {
  let unavailable = false
  let error = null
  let userEnabled = false
  let hasStarted = false

  function sync() {
    if (!audio) return
    audio.loop = true
    audio.volume = defaultVolume
  }

  sync()

  function getState() {
    return {
      available: Boolean(audio) && !unavailable,
      unavailable,
      error,
      playing: Boolean(audio) && !audio.paused && !unavailable,
      muted: Boolean(audio?.muted),
      volume: audio?.volume ?? defaultVolume,
      userEnabled,
      hasStarted,
    }
  }

  async function play() {
    if (!audio || unavailable) return getState()
    sync()
    try {
      await audio.play()
      userEnabled = true
      hasStarted = true
      error = null
    } catch (e) {
      error = e?.message || 'Audio unavailable'
      const code = audio?.error?.code
      const networkOrDecode = code === 1 || code === 2 || code === 3 || code === 4
      if (networkOrDecode) unavailable = true
      try { audio.pause() } catch { /* ignore */ }
    }
    return getState()
  }

  function pause() {
    if (!audio) return getState()
    try { audio.pause() } catch { /* ignore */ }
    return getState()
  }

  // Called on a genuine user interaction (first website interaction / mute toggle).
  // Does not force autoplay outside an interaction.
  async function startFromInteraction() {
    if (!audio || unavailable) return getState()
    if (!audio.paused) {
      userEnabled = true
      hasStarted = true
      return getState()
    }
    return play()
  }

  async function toggleMute() {
    if (!audio || unavailable) return getState()
    audio.muted = !audio.muted
    // Mute/unmute is a genuine user interaction; if music hasn't started yet, try starting.
    if (!hasStarted && !audio.muted) {
      return startFromInteraction()
    }
    if (!hasStarted && audio.muted) {
      // User chose mute before start; remember preference but don't force playback.
      return getState()
    }
    return getState()
  }

  function handleVisibilityChange(isHidden) {
    if (!audio || unavailable) return getState()
    if (isHidden) {
      if (!audio.paused) pause()
      return getState()
    }
    if (userEnabled) return play()
    return getState()
  }

  function markUnavailable(message = 'Audio unavailable') {
    unavailable = true
    error = message
    try { audio?.pause() } catch { /* ignore */ }
    return getState()
  }

  return {
    getState,
    play,
    pause,
    startFromInteraction,
    toggleMute,
    handleVisibilityChange,
    markUnavailable,
  }
}
