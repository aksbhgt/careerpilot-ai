import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react'

const PATH = 'M6 52L50 14l44 38M6 86L50 48l44 38'
const spring = { stiffness: 60, damping: 14, mass: 0.6 }

// The chevrons draw themselves in, then drift at different depths as the mouse moves.
const draw = (delay) => ({
  initial: { pathLength: 0 },
  animate: { pathLength: 1 },
  transition: { duration: 1.6, delay, ease: [0.2, 0.8, 0.2, 1] },
})

// Decorative panel beside the form on large screens. It has no text.
export default function AuthArt() {
  const reduce = useReducedMotion()
  const mx = useMotionValue(0)
  const my = useMotionValue(0)
  const farX = useSpring(useTransform(mx, [-1, 1], [-18, 18]), spring)
  const farY = useSpring(useTransform(my, [-1, 1], [-12, 12]), spring)
  const nearX = useSpring(useTransform(mx, [-1, 1], [42, -42]), spring)
  const nearY = useSpring(useTransform(my, [-1, 1], [28, -28]), spring)

  const onMove = (e) => {
    if (reduce) return
    const r = e.currentTarget.getBoundingClientRect()
    mx.set(((e.clientX - r.left) / r.width - 0.5) * 2)
    my.set(((e.clientY - r.top) / r.height - 0.5) * 2)
  }
  const onLeave = () => {
    mx.set(0)
    my.set(0)
  }

  return (
    <div
      aria-hidden="true"
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      className="relative hidden min-h-[560px] overflow-hidden bg-maroon lg:block"
    >
      <div className="animate-bob absolute inset-0">
        <motion.svg
          style={{ x: farX, y: farY }}
          viewBox="0 0 100 100"
          className="absolute top-[4%] -left-[12%] w-[95%] text-bone/35"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinejoin="miter"
        >
          <motion.path d={PATH} {...draw(0.3)} />
        </motion.svg>
      </div>
      <motion.svg
        style={{ x: nearX, y: nearY }}
        viewBox="0 0 100 100"
        className="absolute -right-[8%] -bottom-[6%] w-[70%] text-black/55"
        fill="none"
        stroke="currentColor"
        strokeWidth="13"
        strokeLinejoin="miter"
      >
        <motion.path d={PATH} {...draw(0.6)} />
      </motion.svg>
      <motion.svg
        style={{ x: farX, y: nearY }}
        viewBox="0 0 100 100"
        className="absolute top-[10%] right-[12%] w-[20%] text-bone"
        fill="none"
        stroke="currentColor"
        strokeWidth="13"
        strokeLinejoin="miter"
      >
        <motion.path d={PATH} {...draw(0.9)} />
      </motion.svg>
    </div>
  )
}
