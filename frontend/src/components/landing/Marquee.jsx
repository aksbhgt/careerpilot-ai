import { useEffect, useRef } from 'react'
import { useReducedMotion } from 'motion/react'
import { features } from './Features'

// Decorative band: the six feature titles sliding in opposite directions.
// It speeds up while you scroll. Hidden from screen readers since it only repeats the feature titles.
function Row({ titles, reverse }) {
  const set = (
    <div className="flex items-center gap-10 pr-10">
      {titles.map((title, i) => (
        <span key={title} className="contents">
          <span
            className={`font-display text-[clamp(2.4rem,6.5vw,5rem)] leading-[1.05] font-extrabold tracking-[-0.04em] whitespace-nowrap ${
              (i % 2 === 0) !== reverse
                ? 'text-bone'
                : 'text-transparent [-webkit-text-stroke:1.5px_rgba(238,233,228,0.55)]'
            }`}
          >
            {title}
          </span>
          <i className="mx-1.5 size-6 shrink-0 rotate-45 border-t-[5px] border-l-[5px] border-brand-strong" />
        </span>
      ))}
    </div>
  )

  return (
    <div
      data-marquee
      className="flex w-max animate-marquee"
      style={{ animationDuration: reverse ? '85s' : '70s', animationDirection: reverse ? 'reverse' : 'normal' }}
    >
      {set}
      {set}
    </div>
  )
}

export default function Marquee() {
  const reduce = useReducedMotion()
  const rootRef = useRef(null)

  useEffect(() => {
    if (reduce) return undefined
    const root = rootRef.current
    const tracks = root.querySelectorAll('[data-marquee]')
    let rate = 1
    let last = window.scrollY
    let raf = 0
    let visible = false

    const tick = () => {
      const y = window.scrollY
      const speed = Math.abs(y - last)
      last = y
      rate += (1 + Math.min(7, speed * 0.5) - rate) * 0.1
      tracks.forEach((t) => {
        const a = t.getAnimations()[0]
        if (a) a.playbackRate = rate
      })
      if (visible) raf = requestAnimationFrame(tick)
    }
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible) {
        last = window.scrollY
        raf = requestAnimationFrame(tick)
      }
    })
    io.observe(root)
    return () => {
      io.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [reduce])

  const titles = features.map((f) => f.title)

  return (
    <section ref={rootRef} aria-hidden="true" className="grid gap-3.5 overflow-hidden border-y border-bone/25 py-8">
      <Row titles={titles} reverse={false} />
      <Row titles={[...titles].reverse()} reverse />
    </section>
  )
}
