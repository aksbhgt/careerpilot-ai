import { useEffect, useRef, useState } from 'react'
import { motion, useInView, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react'

const ease = [0.2, 0.8, 0.2, 1]
const ink = '#140d0e'
const muted = '#7a706e'
const rule = '#d2cbc3'
const pen = '#8a1226'

// An example of the product's core promise: better wording, same facts,
// and a question instead of an invented number. It plays once when it scrolls
// into view, then tilts in 3D with the mouse.
// The sheet is a bone-coloured page with grey placeholder lines, and a black bar at the foot.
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

  const heading = 'mt-6 border-b pb-1.5 font-mono text-[11px] font-medium tracking-[0.1em] uppercase'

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
          style={{ rotateX, rotateY, rotate: -1, transformStyle: 'preserve-3d', color: ink }}
          className="relative bg-[#e9e4de] p-5 pb-0 shadow-[0_40px_70px_-30px_rgba(0,0,0,0.85)] sm:p-7 sm:pb-0"
        >
          {/* One scan line passes over the sheet before the corrections start. */}
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-10 h-0.5 bg-[#921830] shadow-[0_0_22px_6px_rgba(146,24,48,0.5)]"
            initial={{ opacity: 0 }}
            animate={inView ? { top: ['0%', '100%'], opacity: [0, 1, 1, 0] } : { opacity: 0 }}
            transition={{ duration: 1.3, delay: wait, ease: 'easeInOut' }}
          />

          <figcaption className="font-mono text-[11px] font-medium tracking-[0.09em] uppercase" style={{ color: muted }}>
            Example: one line from a project section
          </figcaption>

          <div aria-hidden="true" className="mt-5">
            <div className="h-4 w-[46%]" style={{ background: ink }} />
            <div className="mt-2.5 h-[7px] w-[30%]" style={{ background: rule }} />
          </div>

          <div className="mt-1">
            <p className={heading} style={{ color: muted, borderColor: ink }}>You wrote</p>
            <p className="relative mt-3 pl-3.5 text-[15px] leading-6" style={{ color: muted }}>
              <span aria-hidden="true" className="absolute top-[0.6em] left-0 size-[5px]" style={{ background: pen }} />
              <span
                className={`box-decoration-clone bg-[linear-gradient(#8a1226,#8a1226)] bg-[position:0_100%] bg-no-repeat transition-[background-size] duration-700 ${
                  step >= 1 ? 'bg-[length:100%_2px]' : 'bg-[length:0%_2px]'
                } ${step >= 2 ? 'line-through decoration-[#8a1226] decoration-2' : ''}`}
              >
                Made a library management system in java and mysql. It was good and worked well.
              </span>
            </p>
          </div>

          <div>
            <p className={heading} style={{ color: '#7a1023', borderColor: ink }}>Suggested rewrite</p>
            <p className="relative mt-3 pl-3.5 text-[15px] leading-6 font-medium">
              <span aria-hidden="true" className="absolute top-[0.6em] left-0 size-[5px]" style={{ background: pen }} />
              <motion.span
                initial={false}
                animate={step >= 3 ? { clipPath: 'inset(0 0% 0 0)', x: 0 } : { clipPath: 'inset(0 100% 0 0)', x: -8 }}
                transition={{ duration: 0.7, ease }}
                style={{ z: 22 }}
                className="box-decoration-clone inline bg-[#7a1023] px-1.5 py-0.5 text-[#eee9e4]"
              >
                Developed a library management system using Java and MySQL.
              </motion.span>
            </p>
          </div>

          <div aria-hidden="true" className="mt-6">
            <div className="h-[7px] w-[88%]" style={{ background: rule }} />
            <div className="mt-2.5 h-[7px] w-[70%]" style={{ background: rule }} />
            <div className="mt-2.5 h-[7px] w-[40%]" style={{ background: rule }} />
          </div>

          {/* The black bar reaches the sheet's edges, like the score bar in the design. */}
          <motion.div
            initial={false}
            animate={step >= 4 ? { opacity: 1, y: 0 } : { opacity: 0.0, y: 16 }}
            transition={{ type: 'spring', stiffness: 220, damping: 22 }}
            style={{ z: 40 }}
            className="-mx-5 mt-6 flex gap-3 bg-[#0a0809] px-5 py-4 text-sm text-[#aba3a1] sm:-mx-7 sm:px-7"
          >
            <motion.svg
              viewBox="0 0 24 24"
              className="mt-0.5 size-5 shrink-0 text-[#e2677b]"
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
              <span className="font-medium text-[#eee9e4]">Your input needed.</span> Add what it did, like how
              many books or members it handled. We won't guess numbers.
            </p>
          </motion.div>
        </motion.figure>
      </div>
    </div>
  )
}
