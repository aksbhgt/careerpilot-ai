import { motion, useScroll, useSpring } from 'motion/react'
import Container from './Container'
import Rise from './fx/Rise'
import SplitWords from './fx/SplitWords'
import { LEGAL_POLICY_VERSION } from '../lib/legalConsent'

export default function LegalPage({ title, introduction, children }) {
  const { scrollYProgress } = useScroll()
  const progress = useSpring(scrollYProgress, { stiffness: 140, damping: 28 })

  return (
    <Container size="narrow" className="py-12 sm:py-20">
      <motion.span
        aria-hidden="true"
        style={{ scaleX: progress }}
        className="fixed inset-x-0 top-0 z-[60] h-0.5 origin-left bg-rose"
      />
      <article>
        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="font-mono text-xs tracking-[0.09em] text-rose uppercase"
        >
          Effective 18 December 2026 · Version {LEGAL_POLICY_VERSION}
        </motion.p>
        <SplitWords as="h1" text={title} className="mt-4 text-4xl sm:text-6xl" />
        <motion.p
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.3, ease: [0.2, 0.8, 0.2, 1] }}
          className="mt-5 text-lg leading-8 text-ink-soft"
        >
          {introduction}
        </motion.p>
        <div className="mt-12 space-y-10">{children}</div>
      </article>
    </Container>
  )
}

export function LegalSection({ title, children }) {
  return (
    <Rise as="section" className="border-t border-line pt-6">
      <h2 className="flex items-start gap-3 text-2xl sm:text-3xl">
        <span aria-hidden="true" className="mt-[0.45em] size-2.5 shrink-0 bg-brand" />
        {title}
      </h2>
      <div className="mt-4 space-y-3 leading-7 text-ink-soft sm:pl-[1.4rem]">{children}</div>
    </Rise>
  )
}
