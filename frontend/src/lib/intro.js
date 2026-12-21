// The intro curtain plays once per browser session. Other components wait for it.
export const INTRO_DELAY = 1.05

export function introPending() {
  try {
    return sessionStorage.getItem('cp-intro') !== '1'
  } catch {
    return true
  }
}

export function markIntroPlayed() {
  try {
    sessionStorage.setItem('cp-intro', '1')
  } catch {
    /* storage can be blocked; the curtain then just plays each visit */
  }
}

// Seconds the hero should wait before animating in.
export function introDelay() {
  if (typeof window === 'undefined') return 0
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 0
  return introPending() ? INTRO_DELAY : 0
}
