import { motion } from 'motion/react'

// A sliding maroon block shown while a request runs. Purely decorative.
export default function Working() {
  return (
    <div aria-hidden="true" className="relative mt-4 h-1 w-full overflow-hidden bg-line">
      <motion.span
        className="absolute inset-y-0 w-1/3 bg-rose"
        initial={{ x: '-100%' }}
        animate={{ x: '300%' }}
        transition={{ duration: 1.3, ease: 'easeInOut', repeat: Infinity }}
      />
    </div>
  )
}
