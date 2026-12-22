// A short maroon-and-bone burst when an analysis or rewrite finishes.
// Loaded on demand so it adds nothing to the first page load. Skipped for reduced motion.
export async function celebrate({
  reducedMotion = typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  load = () => import('canvas-confetti'),
  schedule = (fn, ms) => setTimeout(fn, ms),
  doc = typeof document !== 'undefined' ? document : null,
} = {}) {
  if (reducedMotion) return { fired: false, reason: 'reduced_motion' }

  let canvas
  let instance
  const cleanup = () => {
    try {
      instance?.reset?.()
    } catch {
      // ignore cleanup errors
    }
    try {
      canvas?.remove?.()
    } catch {
      // ignore cleanup errors
    }
  }

  try {
    if (!doc?.body || typeof doc.createElement !== 'function') {
      return { fired: false, reason: 'missing_document' }
    }

    const mod = await load()
    const factory = mod?.create || mod?.default?.create
    if (typeof factory !== 'function') return { fired: false, reason: 'missing_create' }

    canvas = doc.createElement('canvas')
    canvas.style.position = 'fixed'
    canvas.style.inset = '0'
    canvas.style.width = '100%'
    canvas.style.height = '100%'
    canvas.style.pointerEvents = 'none'
    canvas.style.zIndex = '9999'
    doc.body.appendChild(canvas)

    instance = factory(canvas, { resize: true, useWorker: false, disableForReducedMotion: true })

    const colors = ['#921830', '#e2677b', '#eee9e4', '#7a1023']
    const shot = (angle, originX) =>
      instance({
        particleCount: 55,
        angle,
        spread: 62,
        origin: { x: originX, y: 0.75 },
        colors,
        scalar: 0.9,
        ticks: 180,
        disableForReducedMotion: true,
      })

    const first = shot(60, 0.1)
    const second = shot(120, 0.9)

    await new Promise((resolve, reject) => {
      schedule(() => {
        Promise.resolve()
          .then(() =>
            instance({
              particleCount: 40,
              spread: 100,
              origin: { y: 0.6 },
              colors,
              scalar: 0.8,
              ticks: 160,
              disableForReducedMotion: true,
            }),
          )
          .then(resolve, reject)
      }, 220)
    })

    // Ensure the initial bursts finish before cleanup.
    await Promise.allSettled([first, second])
    cleanup()
    return { fired: true }
  } catch {
    cleanup()
    return { fired: false, reason: 'error' }
  }
}
