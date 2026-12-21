import { useEffect, useRef } from 'react'
import { useReducedMotion } from 'motion/react'

// A ring that trails the mouse and grows over links and buttons. Mouse only; touch screens skip it.
export default function CursorRing() {
  const reduce = useReducedMotion()
  const ref = useRef(null)

  useEffect(() => {
    if (reduce || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return undefined
    const el = ref.current
    let mx = 0
    let my = 0
    let rx = 0
    let ry = 0
    let shown = false
    let raf = 0

    const onMove = (e) => {
      mx = e.clientX
      my = e.clientY
      if (!shown) {
        shown = true
        rx = mx
        ry = my
        el.style.opacity = '0.9'
      }
    }
    const onLeave = () => {
      shown = false
      el.style.opacity = '0'
    }
    const onOver = (e) => {
      el.dataset.big = e.target.closest('a, button, summary, [data-cursor]') ? 'true' : 'false'
    }
    const loop = () => {
      rx += (mx - rx) * 0.2
      ry += (my - ry) * 0.2
      el.style.transform = `translate3d(${rx.toFixed(1)}px, ${ry.toFixed(1)}px, 0) translate(-50%, -50%)`
      raf = requestAnimationFrame(loop)
    }

    window.addEventListener('pointermove', onMove)
    document.addEventListener('pointerover', onOver)
    document.documentElement.addEventListener('mouseleave', onLeave)
    raf = requestAnimationFrame(loop)
    return () => {
      window.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerover', onOver)
      document.documentElement.removeEventListener('mouseleave', onLeave)
      cancelAnimationFrame(raf)
    }
  }, [reduce])

  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-big="false"
      className="pointer-events-none fixed top-0 left-0 z-[90] size-9 rounded-full border-[1.5px] border-rose opacity-0 transition-[width,height,background-color,opacity] duration-300 data-[big=true]:size-[72px] data-[big=true]:bg-rose/15 max-lg:hidden"
    />
  )
}
