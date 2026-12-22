import { motion } from 'motion/react'

const tones = {
  error: 'border-red-400/40 bg-red-500/10 text-red-300',
  success: 'border-emerald-400/40 bg-emerald-500/10 text-emerald-200',
}

// Errors shake once when they appear; success messages just slide in.
export default function Alert({ tone = 'error', children }) {
  return (
    <motion.div
      role={tone === 'error' ? 'alert' : 'status'}
      initial={{ opacity: 0, y: -8 }}
      animate={tone === 'error' ? { opacity: 1, y: 0, x: [0, -9, 9, -6, 6, 0] } : { opacity: 1, y: 0 }}
      transition={{ duration: tone === 'error' ? 0.5 : 0.35 }}
      className={`border px-4 py-3 text-sm ${tones[tone]}`}
    >
      {children}
    </motion.div>
  )
}
