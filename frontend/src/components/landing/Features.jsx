import { motion } from 'motion/react'
import Container from '../Container'
import Reveal from '../fx/Reveal'
import SplitWords from '../fx/SplitWords'

const ease = [0.2, 0.8, 0.2, 1]

// Exported so the marquee band can repeat the titles.
export const features = [
  {
    title: 'ATS score for your role',
    text: 'ATS (applicant tracking system) software scans resumes before a person reads them. Your score shows how well yours would hold up, and why.',
  },
  {
    title: 'Missing skills and keywords',
    text: 'See the skills and words employers look for in your target role, so you can add the ones you really have.',
  },
  {
    title: 'Rewrites that stay true',
    text: "We improve wording, structure and your summary. We never add experience, skills or marks you didn't give us.",
  },
  {
    title: 'Download as PDF',
    text: 'Get your improved resume in one clean, professional layout that screening software can read.',
  },
  {
    title: 'Interview questions and answers',
    text: 'Practice technical and HR questions for your role, with suggested answers to learn from.',
  },
  {
    title: 'Mock interview with feedback',
    text: 'Type your answers to practice questions and get feedback on each one.',
  },
]

// One cell of the grid. A soft light follows the pointer and the cell fills maroon on hover.
function Cell({ feature, index }) {
  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`)
    e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`)
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -8% 0px' }}
      transition={{ duration: 0.7, delay: (index % 2) * 0.08, ease }}
      onPointerMove={onMove}
      className="group relative overflow-hidden border-r border-b border-bone/25 p-7 transition-colors duration-300 after:absolute after:top-3 after:right-4 after:-translate-x-2.5 after:opacity-0 after:transition after:duration-300 after:content-['→'] hover:bg-maroon hover:after:translate-x-0 hover:after:opacity-100 sm:p-8"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{
          background:
            'radial-gradient(280px circle at var(--mx, 50%) var(--my, 50%), rgba(238,233,228,0.16), transparent 70%)',
        }}
      />
      <dt className="relative font-display text-xl leading-tight font-bold">
        {feature.title}
      </dt>
      <dd className="relative mt-3 text-ink-soft transition-colors duration-300 group-hover:text-bone/90">
        {feature.text}
      </dd>
    </motion.div>
  )
}

export default function Features() {
  return (
    <section id="features">
      <Container className="grid gap-12 py-16 sm:py-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16 lg:py-28">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <SplitWords
            as="h2"
            text="Everything you need before you apply"
            className="text-4xl leading-[1.02] sm:text-5xl lg:text-6xl"
          />
          <Reveal as="p" delay={0.25} className="mt-5 max-w-md text-lg text-ink-soft">
            For students and freshers writing a first resume, or fixing an old one.
          </Reveal>
        </div>
        <dl className="grid border-t border-l border-bone/25 sm:grid-cols-2">
          {features.map((feature, i) => (
            <Cell key={feature.title} feature={feature} index={i} />
          ))}
        </dl>
      </Container>
    </section>
  )
}
