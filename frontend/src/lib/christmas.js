// Temporary Christmas experience window (Asia/Kolkata / IST, UTC+05:30, no DST).
// Start: 2026-12-22 00:00:00 IST (inclusive)
// End:   2027-01-02 00:00:00 IST (exclusive)
export const CHRISTMAS_START_MS = Date.parse('2026-12-21T18:30:00.000Z')
export const CHRISTMAS_END_MS = Date.parse('2027-01-01T18:30:00.000Z')

export const CHRISTMAS_AUDIO_SRC = '/audio/christmas-silent-night.mp3'
export const CHRISTMAS_DEFAULT_VOLUME = 0.12

export function isChristmasActive(now = new Date()) {
  const ms = now instanceof Date ? now.getTime() : Number(now)
  if (!Number.isFinite(ms)) return false
  return ms >= CHRISTMAS_START_MS && ms < CHRISTMAS_END_MS
}

export function shouldShowSnow({ active, reducedMotion }) {
  return Boolean(active) && !reducedMotion
}

export function getSnowflakeCount({ reducedMotion, isMobile }) {
  if (reducedMotion) return 0
  return isMobile ? 18 : 34
}

// Small testable controller for the music toggle. Accepts an audio-like object:
// { volume, muted, loop, paused, play(), pause(), addEventListener(), removeEventListener() }
export function createChristmasAudioController(audio, { defaultVolume = CHRISTMAS_DEFAULT_VOLUME } = {}) {
  let unavailable = false
  let error = null
  let userEnabled = false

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
    }
  }

  async function play() {
    if (!audio || unavailable) return getState()
    sync()
    try {
      await audio.play()
      userEnabled = true
      error = null
    } catch (e) {
      // Missing file / autoplay-policy / decode errors are handled gracefully.
      error = e?.message || 'Audio unavailable'
      // If the media is missing/broken, mark unavailable when we can tell.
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

  async function togglePlay() {
    if (!audio || unavailable) return getState()
    if (audio.paused) return play()
    pause()
    userEnabled = false
    return getState()
  }

  function toggleMute() {
    if (!audio || unavailable) return getState()
    audio.muted = !audio.muted
    return getState()
  }

  function handleVisibilityChange(isHidden) {
    if (!audio || unavailable) return getState()
    if (isHidden) {
      if (!audio.paused) pause()
      return getState()
    }
    // Only resume if the user explicitly enabled music before hiding.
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
    togglePlay,
    toggleMute,
    handleVisibilityChange,
    markUnavailable,
  }
}
