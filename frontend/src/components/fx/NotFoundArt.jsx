import { useEffect } from 'react'
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react'

const PATH = 'M6 52L50 14l44 38M6 86L50 48l44 38'
const spring = { stiffness: 50, damping: 14, mass: 0.7 }

// Decorative background for the 404 page: a huge outlined "404" and a pair of chevrons
// that look lost. Both drift slightly with the mouse. It carries no information.
export default function NotFoundArt() {
  const reduce = useReducedMotion()
  const mx = useMotionValue(0)
  const my = useMotionValue(0)
  const bigX = useSpring(useTransform(mx, [-1, 1], [-26, 26]), spring)
  const bigY = useSpring(useTransform(my, [-1, 1], [-16, 16]), spring)
  const chevX = useSpring(useTransform(mx, [-1, 1], [46, -46]), spring)
  const chevY = useSpring(useTransform(my, [-1, 1], [30, -30]), spring)

  useEffect(() => {
    if (reduce) return undefined
    const onMove = (e) => {
      if (e.pointerType !== 'mouse') return
      mx.set((e.clientX / window.innerWidth - 0.5) * 2)
      my.set((e.clientY / window.innerHeight - 0.5) * 2)
    }
    window.addEventListener('pointermove', onMove)
    return () => window.removeEventListener('pointermove', onMove)
  }, [reduce, mx, my])

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <motion.p
        style={{ x: bigX, y: bigY, WebkitTextStroke: '2px rgba(238, 233, 228, 0.16)' }}
        initial={{ opacity: 0, scale: 0.92 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 1.1, ease: [0.2, 0.8, 0.2, 1] }}
        className="absolute top-1/2 -right-6 -translate-y-1/2 font-display text-[44vw] leading-none font-black text-transparent select-none sm:text-[24rem]"
      >
        404
      </motion.p>
      <motion.div style={{ x: chevX, y: chevY }} className="absolute right-[5%] bottom-[4%] w-[30%] max-w-[15rem] opacity-70 sm:right-[7%] sm:w-[22%]">
        <motion.svg
          viewBox="0 0 100 100"
          className="w-full text-maroon"
          fill="none"
          stroke="currentColor"
          strokeWidth="13"
          strokeLinejoin="miter"
          animate={reduce ? undefined : { rotate: [-8, 10, -4, 8, -8], y: [0, -10, 0, -6, 0] }}
          transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
        >
          <motion.path d={PATH} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.6, delay: 0.4, ease: [0.2, 0.8, 0.2, 1] }} />
        </motion.svg>
      </motion.div>
    </div>
  )
}
