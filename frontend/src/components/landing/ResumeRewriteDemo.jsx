import { useEffect, useRef, useState } from 'react'
import { motion, useInView, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react'

const ease = [0.2, 0.8, 0.2, 1]

// An example of the product's core promise: better wording, same facts,
// and a question instead of an invented number. It plays once when it scrolls
// into view, then tilts in 3D with the mouse.
export default function ResumeRewriteDemo({ className = '', style, wait = 0 }) {
  const reduce = useReducedMotion()
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, amount: 0.35 })
  const [step, setStep] = useState(0) // 1 marked, 2 struck, 3 rewrite, 4 note

  const px = useMotionValue(0)
  const py = useMotionValue(0)
  const rotateY = useSpring(useTransform(px, [-1, 1], [-9, 9]), { stiffness: 110, damping: 16 })
  const rotateX = useSpring(useTransform(py, [-1, 1], [7, -7]), { stiffness: 110, damping: 16 })

  useEffect(() => {
    if (!inView) return undefined
    if (reduce) {
      setStep(4)
      return undefined
    }
    const timers = [700, 1800, 2500, 3700].map((ms, i) => setTimeout(() => setStep(i + 1), ms + wait * 1000))
    return () => timers.forEach(clearTimeout)
  }, [inView, reduce, wait])

  const onMove = (e) => {
    if (reduce || e.pointerType !== 'mouse') return
    const r = e.currentTarget.getBoundingClientRect()
    px.set(((e.clientX - r.left) / r.width - 0.5) * 2)
    py.set(((e.clientY - r.top) / r.height - 0.5) * 2)
  }
  const onLeave = () => {
    px.set(0)
    py.set(0)
  }

  return (
    <div
      ref={ref}
      className={className}
      style={{ ...style, perspective: 1200 }}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
    >
      <div className="animate-bob">
        <motion.figure
          style={{ rotateX, rotateY, rotate: -1, transformStyle: 'preserve-3d' }}
          className="relative rounded-sm bg-bone p-5 text-[#140d0e] shadow-[0_40px_80px_-30px_rgba(122,16,35,0.65)] sm:p-7"
        >
          {/* One scan line passes over the sheet before the corrections start. */}
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-brand shadow-[0_0_22px_6px_rgba(146,24,48,0.45)]"
            initial={{ opacity: 0 }}
            animate={inView ? { top: ['0%', '100%'], opacity: [0, 1, 1, 0] } : { opacity: 0 }}
            transition={{ duration: 1.3, delay: wait, ease: 'easeInOut' }}
          />

          <figcaption className="text-sm font-medium text-[#7a706e]">
            Example: one line from a project section
          </figcaption>

          <div className="mt-5">
            <p className="text-sm font-medium text-[#7a706e]">You wrote</p>
            <p className="mt-2 border-l-2 border-[#d2cbc3] pl-4 text-base text-[#7a706e]">
              <span
                className={`box-decoration-clone bg-[linear-gradient(var(--color-brand),var(--color-brand))] bg-[position:0_100%] bg-no-repeat transition-[background-size] duration-700 ${
                  step >= 1 ? 'bg-[length:100%_2px]' : 'bg-[length:0%_2px]'
                } ${step >= 2 ? 'line-through decoration-brand decoration-2' : ''}`}
              >
                Made a library management system in java and mysql. It was good and worked well.
              </span>
            </p>
          </div>

          <div className="mt-5">
            <p className="text-sm font-medium text-brand">Suggested rewrite</p>
            <motion.p
              initial={false}
              animate={step >= 3 ? { clipPath: 'inset(0 0% 0 0)', x: 0 } : { clipPath: 'inset(0 100% 0 0)', x: -8 }}
              transition={{ duration: 0.7, ease }}
              style={{ z: 22 }}
              className="mt-2 rounded-sm border-l-2 border-brand bg-[#ecd3d8] px-4 py-3 text-base font-medium"
            >
              Developed a library management system using Java and MySQL.
            </motion.p>
          </div>

          <motion.div
            initial={false}
            animate={step >= 4 ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 16, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 220, damping: 20 }}
            style={{ z: 40 }}
            className="mt-5 flex gap-3 rounded-sm border border-[#d2cbc3] bg-white/70 p-4 text-sm text-[#5d5452]"
          >
            <motion.svg
              viewBox="0 0 24 24"
              className="mt-0.5 size-5 shrink-0 text-brand"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              animate={step >= 4 ? { scale: [1, 1.2, 1] } : { scale: 1 }}
              transition={{ duration: 2.4, repeat: Infinity, delay: 0.8 }}
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 11v5M12 8h.01" />
            </motion.svg>
            <p>
              <span className="font-medium text-[#140d0e]">Your input needed.</span> Add what it did, like how
              many books or members it handled. We won't guess numbers.
            </p>
          </motion.div>
        </motion.figure>
      </div>
    </div>
  )
}
