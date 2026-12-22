import { useEffect } from 'react'
import { animate, motion, useMotionValue, useTransform } from 'motion/react'

// The ring draws itself and the number counts up to the score.
export default function ScoreRing({ value }) {
  const score = Math.max(0, Math.min(100, Number(value) || 0))
  const progress = useMotionValue(0)
  const shown = useTransform(progress, (v) => Math.round(v))
  const fill = useTransform(progress, (v) => v / 100)

  useEffect(() => {
    const controls = animate(progress, score, { duration: 1.7, delay: 0.35, ease: [0.2, 0.8, 0.2, 1] })
    return () => controls.stop()
  }, [score, progress])

  return (
    <div className="relative size-36 shrink-0">
      <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden="true">
        <circle cx="60" cy="60" r="52" fill="none" stroke="var(--color-line)" strokeWidth="8" />
        <motion.circle
          cx="60"
          cy="60"
          r="52"
          fill="none"
          stroke="var(--color-rose)"
          strokeWidth="8"
          strokeLinecap="butt"
          style={{ pathLength: fill }}
        />
      </svg>
      <p className="absolute inset-0 flex items-baseline justify-center pt-[2.6rem] font-display text-4xl font-bold tabular-nums">
        <span aria-hidden="true"><motion.span>{shown}</motion.span></span>
        <span className="sr-only">{score}</span>
        <span className="text-lg font-normal text-ink-soft">/100</span>
      </p>
    </div>
  )
}
