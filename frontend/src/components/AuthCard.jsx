import { motion } from 'motion/react'
import AuthArt from './fx/AuthArt'
import SplitWords from './fx/SplitWords'

const ease = [0.2, 0.8, 0.2, 1]

const fade = (delay) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.7, delay, ease },
})

export default function AuthCard({ title, subtitle, footer, children }) {
  const headingClass = 'text-4xl sm:text-5xl'

  return (
    <div className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <AuthArt />
      <div className="px-4 py-12 sm:px-6 sm:py-20 lg:flex lg:items-center lg:px-16">
        <div className="mx-auto w-full max-w-md">
          {typeof title === 'string' ? (
            <SplitWords as="h1" text={title} className={headingClass} />
          ) : (
            <h1 className={headingClass}>{title}</h1>
          )}
          {subtitle && (
            <motion.p {...fade(0.2)} className="mt-3 text-ink-soft">
              {subtitle}
            </motion.p>
          )}
          <div className="mt-8" style={{ perspective: 1200 }}>
            <motion.div
              initial={{ opacity: 0, y: 36, rotateX: 14 }}
              animate={{ opacity: 1, y: 0, rotateX: 0 }}
              transition={{ duration: 0.9, delay: 0.15, ease }}
              style={{ transformOrigin: '50% 0%' }}
              className="auth-stagger relative border border-bone/25 bg-surface p-6 sm:p-8"
            >
              <motion.span
                aria-hidden="true"
                className="absolute inset-x-0 -top-px h-1 origin-left bg-brand"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 1, delay: 0.7, ease }}
              />
              {children}
            </motion.div>
          </div>
          {footer && (
            <motion.p {...fade(0.9)} className="mt-6 text-sm text-ink-soft">
              {footer}
            </motion.p>
          )}
        </div>
      </div>
    </div>
  )
}
