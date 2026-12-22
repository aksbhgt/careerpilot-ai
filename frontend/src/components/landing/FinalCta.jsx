import { useRef } from 'react'
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react'
import Button from '../Button'
import Container from '../Container'
import Reveal from '../fx/Reveal'
import SplitWords from '../fx/SplitWords'

function Chevrons({ className, style }) {
  return (
    <motion.svg
      viewBox="0 0 100 100"
      fill="none"
      stroke="currentColor"
      strokeWidth="13"
      strokeLinejoin="miter"
      aria-hidden="true"
      className={className}
      style={style}
    >
      <path d="M6 52L50 14l44 38M6 86L50 48l44 38" />
    </motion.svg>
  )
}

export default function FinalCta() {
  const reduce = useReducedMotion()
  const ref = useRef(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] })
  const bigY = useTransform(scrollYProgress, [0, 1], [90, -90])
  const smallY = useTransform(scrollYProgress, [0, 1], [-55, 55])

  return (
    <section ref={ref} className="relative overflow-hidden bg-bone text-[#140d0e]">
      <Chevrons
        style={reduce ? undefined : { y: bigY }}
        className="pointer-events-none absolute -right-[2%] -bottom-[12%] w-[min(52vw,560px)] text-maroon opacity-[0.14] md:opacity-100"
      />
      <Chevrons
        style={reduce ? undefined : { y: smallY }}
        className="pointer-events-none absolute top-[-8%] right-[30%] hidden w-[min(18vw,200px)] text-[#140d0e] opacity-[0.08] md:block"
      />
      <Container className="relative py-16 sm:py-24 lg:py-32">
        <SplitWords
          as="h2"
          text="See where your resume stands"
          className="max-w-[11ch] text-[clamp(2.4rem,7.4vw,6rem)] leading-[0.96] tracking-[-0.045em]"
        />
        <Reveal as="p" delay={0.25} className="mt-5 max-w-md text-xl text-[#4b4244]">
          Upload it, choose a role, and see your score and fixes.
        </Reveal>
        <Reveal delay={0.35} className="mt-9">
          <Button
            to="/signup"
            size="lg"
            variant="paper"
            className="relative after:absolute after:-inset-px after:animate-ring after:border after:border-brand after:content-['']"
          >
            Analyze my resume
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
          </Button>
        </Reveal>
        <Reveal as="p" delay={0.45} className="mt-5 font-mono text-xs text-[#4b4244]">
          Free while we're in early access. No card needed.
        </Reveal>
      </Container>
    </section>
  )
}
