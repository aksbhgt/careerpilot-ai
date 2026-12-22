import { useEffect } from 'react'
import { animate, motion, useMotionValue, useTransform } from 'motion/react'

// A small ring for scores out of 10. It draws itself and the number counts up.
export default function ScoreBadge({ value, max = 10 }) {
  const score = Math.max(0, Math.min(max, Number(value) || 0))
  const progress = useMotionValue(0)
  const shown = useTransform(progress, (v) => Math.round(v))
  const fill = useTransform(progress, (v) => v / max)

  useEffect(() => {
    const controls = animate(progress, score, { duration: 1.3, delay: 0.25, ease: [0.2, 0.8, 0.2, 1] })
    return () => controls.stop()
  }, [score, progress])

  return (
    <div className="relative size-20 shrink-0">
      <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden="true">
        <circle cx="60" cy="60" r="52" fill="none" stroke="var(--color-line)" strokeWidth="9" />
        <motion.circle cx="60" cy="60" r="52" fill="none" stroke="var(--color-rose)" strokeWidth="9" style={{ pathLength: fill }} />
      </svg>
      <p className="absolute inset-0 flex items-center justify-center font-display text-2xl font-bold tabular-nums">
        <span aria-hidden="true"><motion.span>{shown}</motion.span></span>
        <span className="sr-only">{Math.round(score)}</span>
      </p>
    </div>
  )
}
