// A short maroon-and-bone burst when an analysis or rewrite finishes.
// Loaded on demand so it adds nothing to the first page load. Skipped for reduced motion.
export async function celebrate() {
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const { default: confetti } = await import('canvas-confetti')
    const colors = ['#921830', '#e2677b', '#eee9e4', '#7a1023']
    const shot = (angle, originX) =>
      confetti({ particleCount: 55, angle, spread: 62, origin: { x: originX, y: 0.75 }, colors, scalar: 0.9, ticks: 180, disableForReducedMotion: true })
    shot(60, 0.1)
    shot(120, 0.9)
    setTimeout(() => confetti({ particleCount: 40, spread: 100, origin: { y: 0.6 }, colors, scalar: 0.8, ticks: 160 }), 220)
  } catch {
    // Confetti is decoration. Ignore any failure.
  }
}
