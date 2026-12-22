import { useState } from 'react'
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react'
import Button from '../Button'
import Container from '../Container'
import { introDelay } from '../../lib/intro'
import ResumeRewriteDemo from './ResumeRewriteDemo'

const ease = [0.2, 0.8, 0.2, 1]

const rise = (delay) => ({
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.8, delay, ease },
})

// One line of the headline, sliding up from behind a clipped edge.
function Line({ delay, children }) {
  return (
    <span className="-mx-[0.15em] -mb-[0.12em] block overflow-hidden px-[0.15em] pb-[0.12em]">
      <motion.span
        className="inline-block"
        initial={{ y: '112%' }}
        animate={{ y: 0 }}
        transition={{ duration: 0.9, delay, ease }}
      >
        {children}
      </motion.span>{' '}
    </span>
  )
}

function Arrow() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="square"
      aria-hidden="true"
    >
      <path d="M4 12h15M13 6l6 6-6 6" />
    </svg>
  )
}

export default function Hero() {
  const reduce = useReducedMotion()
  const [wait] = useState(introDelay) // seconds to hold off while the intro curtain lifts
  const { scrollY } = useScroll()
  const titleY = useTransform(scrollY, [0, 900], [0, 60])
  const stageY = useTransform(scrollY, [0, 900], [0, -60])

  return (
    <section className="relative z-10 bg-paper">
      <Container className="grid gap-10 pt-10 pb-16 sm:pt-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-x-16 lg:gap-y-14 lg:pt-20 lg:pb-0">
        <motion.h1
          style={reduce ? undefined : { y: titleY }}
          className="text-[clamp(2.1rem,9vw,6.4rem)] leading-[0.98] tracking-[-0.045em] lg:col-span-2"
        >
          <Line delay={wait + 0.1}>Get your resume</Line>
          <Line delay={wait + 0.2}>ready for your</Line>
          <Line delay={wait + 0.3}>
            <span
              style={{ animationDelay: `${wait + 1.1}s` }}
              className="animate-sweep -mx-[0.14em] box-decoration-clone bg-[linear-gradient(var(--color-maroon),var(--color-maroon))] bg-[length:0%_86%] bg-[position:0_62%] bg-no-repeat px-[0.14em]">
              first job
            </span>
          </Line>
        </motion.h1>

        <div className="min-w-0 lg:pb-14">
          <motion.p {...rise(wait + 0.5)} className="max-w-md text-lg text-ink-soft sm:text-xl">
            Upload your resume, choose the role you want, and get a score, clear fixes and interview practice. Built
            for students and freshers in India. Every line stays true to what you've actually done.
          </motion.p>
          <motion.div {...rise(wait + 0.65)} className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Button to="/signup" size="lg">
              Analyze my resume
              <Arrow />
            </Button>
            <Button href="#how-it-works" variant="secondary" size="lg">
              See how it works
            </Button>
          </motion.div>
          <motion.p {...rise(wait + 0.8)} className="mt-5 font-mono text-xs text-ink-soft">
            Free while we're in early access. PDF or DOCX, up to 2&nbsp;MB.
          </motion.p>
        </div>

        <motion.div
          {...rise(wait + 0.4)}
          style={reduce ? undefined : { y: stageY }}
          className="relative z-10 mx-auto w-full max-w-[540px] min-w-0 lg:mx-0 lg:-mb-40 lg:justify-self-end"
        >
          <ResumeRewriteDemo wait={wait} />
        </motion.div>
      </Container>
    </section>
  )
}
