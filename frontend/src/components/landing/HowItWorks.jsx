import { useEffect, useRef, useState } from 'react'
import { motion, useInView, useMotionValueEvent, useScroll, useTransform } from 'motion/react'
import Container from '../Container'
import SplitWords from '../fx/SplitWords'

const ease = [0.2, 0.8, 0.2, 1]

const steps = [
  {
    title: 'Upload your resume',
    text: 'Add a PDF or DOCX and tell us the job you want, for example Junior Java Developer or Data Entry Executive.',
  },
  {
    title: 'Get your score and fixes',
    text: 'See your ATS score, the skills your resume is missing for that role, and the sections that need work.',
  },
  {
    title: 'Improve it and practice',
    text: 'Get clearer wording for your bullets and summary, download the new resume as a PDF, then practice interview questions for the same role.',
  },
]

// True from the md breakpoint up, where the three steps sit side by side.
function useWide() {
  const [wide, setWide] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)')
    const update = () => setWide(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])
  return wide
}

function Step({ index, step, progress, wide }) {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, amount: 0.6 })
  const [reached, setReached] = useState(false)
  const threshold = index === 0 ? 0.03 : index / 3 + 0.02

  useEffect(() => setReached(progress.get() >= threshold), [progress, threshold])
  useMotionValueEvent(progress, 'change', (v) => setReached(v >= threshold))

  // Side by side: the number fills when the route line reaches it. Stacked: when it scrolls into view.
  const on = wide ? reached : inView

  return (
    <li
      ref={ref}
      className="border-t border-bone/25 pt-8 pb-10 md:border-t-0 md:border-l md:pt-16 md:pr-7 md:pb-2 md:pl-7 md:first:border-l-0 md:first:pl-0"
    >
      <span
        aria-hidden="true"
        className={`block font-display text-[clamp(4.5rem,9vw,7.5rem)] leading-[0.85] font-extrabold tracking-[-0.06em] transition-[color,-webkit-text-stroke-color] duration-500 ${
          on
            ? 'text-bone [-webkit-text-stroke:1.5px_var(--color-bone)]'
            : 'text-transparent [-webkit-text-stroke:1.5px_rgba(238,233,228,0.6)]'
        }`}
      >
        {index + 1}
      </span>
      <motion.div
        initial={false}
        animate={{ opacity: on ? 1 : 0.4, x: on ? 0 : -12 }}
        transition={{ duration: 0.6, ease }}
      >
        <h3 className="mt-7 text-2xl">{step.title}</h3>
        <p className="mt-2.5 max-w-sm text-bone/80">{step.text}</p>
      </motion.div>
    </li>
  )
}

export default function HowItWorks() {
  const wrapRef = useRef(null)
  const wide = useWide()
  const { scrollYProgress: progress } = useScroll({ target: wrapRef, offset: ['start 90%', 'start 40%'] })
  const markerLeft = useTransform(progress, (v) => `${v * 100}%`)
  const markerOpacity = useTransform(progress, [0, 0.02, 0.97, 1], [0, 1, 1, 0])

  return (
    <section id="how-it-works" className="relative bg-maroon">
      <Container className="py-16 sm:py-24 lg:pt-[17rem] lg:pb-28">
        <SplitWords as="h2" text="How it works" className="text-4xl leading-[1.02] sm:text-5xl lg:text-6xl" />
        <motion.p
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.8, delay: 0.25, ease }}
          className="mt-5 max-w-md text-lg text-bone/80"
        >
          Three steps, in this order.
        </motion.p>

        <div ref={wrapRef} className="relative mt-16">
          {/* The route: a thin line across the top, filled by scroll, with the logo chevrons flying along it. */}
          <div aria-hidden="true" className="absolute inset-x-0 top-0 hidden h-px bg-bone/30 md:block" />
          <motion.div
            aria-hidden="true"
            style={{ scaleX: progress }}
            className="absolute inset-x-0 top-0 hidden h-0.5 origin-left bg-bone md:block"
          />
          <motion.div
            aria-hidden="true"
            style={{ left: markerLeft, opacity: markerOpacity }}
            className="absolute top-0 hidden size-7 -translate-x-1/2 -translate-y-1/2 place-items-center bg-black md:grid"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-4 rotate-90 text-bone"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M4 9l8-6 8 6M4 20l8-6 8 6" />
            </svg>
          </motion.div>

          <ol className="grid md:grid-cols-3">
            {steps.map((step, i) => (
              <Step key={step.title} index={i} step={step} progress={progress} wide={wide} />
            ))}
          </ol>
        </div>
      </Container>
    </section>
  )
}
