// A short maroon-and-bone burst when an analysis or rewrite finishes.
// Loaded on demand so it adds nothing to the first page load. Skipped for reduced motion.
export async function celebrate({
  reducedMotion = typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  load = () => import('canvas-confetti'),
  schedule = (fn, ms) => setTimeout(fn, ms),
} = {}) {
  try {
    if (reducedMotion) return { fired: false, reason: 'reduced_motion' }
    const mod = await load()
    const confetti = mod?.default || mod
    if (typeof confetti !== 'function') return { fired: false, reason: 'missing' }
    const colors = ['#921830', '#e2677b', '#eee9e4', '#7a1023']
    const base = {
      colors,
      disableForReducedMotion: true,
      useWorker: false,
      zIndex: 9999,
    }
    const shot = (angle, originX) =>
      confetti({ ...base, particleCount: 55, angle, spread: 62, origin: { x: originX, y: 0.75 }, scalar: 0.9, ticks: 180 })
    shot(60, 0.1)
    shot(120, 0.9)
    schedule(() => {
      confetti({ ...base, particleCount: 40, spread: 100, origin: { y: 0.6 }, scalar: 0.8, ticks: 160 })
    }, 220)
    return { fired: true }
  } catch {
    // Confetti is decoration. Ignore any failure.
    return { fired: false, reason: 'error' }
  }
}
