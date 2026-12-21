import { useRef } from 'react'
import { motion, useInView } from 'motion/react'
import Container from '../Container'
import Reveal from '../fx/Reveal'
import SplitWords from '../fx/SplitWords'

const ease = [0.2, 0.8, 0.2, 1]

const promises = [
  {
    title: 'Nothing is made up',
    text: "We reword what you've written. We never add skills, jobs or marks you haven't told us about. If something looks missing, we ask you.",
  },
  {
    title: 'We keep the text, not the file',
    text: 'Your uploaded file is read and not stored. We save only the text from it, so you can see your results again.',
  },
  {
    title: 'Delete whenever you like',
    text: 'Remove a single resume or your whole account. Deleting removes everything we stored.',
  },
  {
    title: 'Shared only to get your results',
    text: "When AI analysis is available, your resume text is processed to provide results. We don't sell your data or share it with employers.",
  },
]

// One promise: its rule line draws across, the check draws itself, then the text lifts in.
function Pledge({ promise, index }) {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: '0px 0px -8% 0px' })
  const delay = index * 0.1

  return (
    <li ref={ref} className="relative flex gap-5 py-7">
      <motion.span
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-px origin-left bg-bone/30"
        initial={{ scaleX: 0 }}
        animate={{ scaleX: inView ? 1 : 0 }}
        transition={{ duration: 1.1, delay: delay + 0.2, ease }}
      />
      <svg
        viewBox="0 0 24 24"
        className="mt-0.5 size-6 shrink-0 text-bone"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="square"
        aria-hidden="true"
      >
        <motion.path
          d="M4 12.5l5 5L20 6.5"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: inView ? 1 : 0 }}
          transition={{ duration: 0.6, delay: delay + 0.35, ease }}
        />
      </svg>
      <motion.div
        initial={{ opacity: 0, y: 22 }}
        animate={inView ? { opacity: 1, y: 0 } : { opacity: 0, y: 22 }}
        transition={{ duration: 0.7, delay, ease }}
      >
        <h3 className="text-xl">{promise.title}</h3>
        <p className="mt-1.5 text-bone/80">{promise.text}</p>
      </motion.div>
    </li>
  )
}

export default function Privacy() {
  return (
    <section id="privacy" className="bg-maroon">
      <Container className="grid gap-12 py-16 sm:py-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:gap-16 lg:py-28">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <SplitWords
            as="h2"
            text="Your resume stays yours"
            className="text-4xl leading-[1.02] sm:text-5xl lg:text-6xl"
          />
          <Reveal as="p" delay={0.25} className="mt-5 max-w-md text-lg text-bone/80">
            A resume is personal. Here is exactly what we do with it.
          </Reveal>
        </div>
        <ul className="border-t border-bone/30">
          {promises.map((promise, i) => (
            <Pledge key={promise.title} promise={promise} index={i} />
          ))}
        </ul>
      </Container>
    </section>
  )
}
