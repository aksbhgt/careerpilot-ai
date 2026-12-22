import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { introPending, markIntroPlayed } from '../../lib/intro'

// A maroon curtain with the logo chevrons that lifts away on the first visit of a session.
export default function Curtain() {
  const reduce = useReducedMotion()
  const [gone, setGone] = useState(() => !introPending())

  useEffect(() => {
    if (reduce) markIntroPlayed()
  }, [reduce])

  if (gone || reduce) return null

  return (
    <motion.div
      aria-hidden="true"
      className="fixed inset-0 z-[100] grid place-items-center bg-maroon"
      initial={{ y: 0 }}
      animate={{ y: '-100%' }}
      transition={{ duration: 0.95, delay: 0.55, ease: [0.76, 0, 0.24, 1] }}
      onAnimationComplete={() => {
        markIntroPlayed()
        setGone(true)
      }}
    >
      <motion.svg
        viewBox="0 0 32 32"
        className="size-14"
        initial={{ opacity: 0, y: 26 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }}
      >
        <path
          d="M5 15l11-9 11 9M5 26l11-9 11 9"
          fill="none"
          stroke="#EEE9E4"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </motion.svg>
    </motion.div>
  )
}
