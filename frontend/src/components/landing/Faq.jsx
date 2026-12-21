import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import Container from '../Container'
import SplitWords from '../fx/SplitWords'

const ease = [0.2, 0.8, 0.2, 1]

const faqs = [
  {
    question: 'Is it free?',
    answer: "Yes, while we're in early access. There is a limit on how many resumes you can analyze.",
  },
  {
    question: 'Which files can I upload?',
    answer:
      'PDF or DOCX, up to 2\u00a0MB. If your PDF is a scan or a photo, we cannot read it yet. Export a text-based PDF from Word or Google Docs instead.',
  },
  {
    question: "Will it add skills or experience I don't have?",
    answer:
      'No. It rewords what you wrote. If something looks missing, it asks you, and you decide whether it is true before it goes in your resume.',
  },
  {
    question: 'What is an ATS score?',
    answer:
      'Many companies use applicant tracking systems (ATS) to scan resumes before a person reads them. The score shows how easy your resume is for that software to read and match to your role. It is a guide, not a promise that you will be shortlisted.',
  },
  {
    question: 'Can I delete my resume?',
    answer:
      'Yes. You can delete any resume, or your whole account, and everything we stored goes with it.',
  },
]

// Still a native <details>, so it works without scripts. The height animation is added on top.
function Item({ item, isOpen, onToggle }) {
  const detailsRef = useRef(null)
  const bodyRef = useRef(null)
  const first = useRef(true)

  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const details = detailsRef.current
    const body = bodyRef.current
    if (isOpen) {
      details.open = true
      body.animate(
        [
          { height: '0px', opacity: 0 },
          { height: `${body.scrollHeight}px`, opacity: 1 },
        ],
        { duration: 400, easing: 'cubic-bezier(.2,.8,.2,1)' },
      )
    } else if (details.open) {
      const a = body.animate(
        [
          { height: `${body.offsetHeight}px`, opacity: 1 },
          { height: '0px', opacity: 0 },
        ],
        { duration: 260, easing: 'ease' },
      )
      a.onfinish = () => {
        details.open = false
      }
    }
  }, [isOpen])

  return (
    <details ref={detailsRef} className="group relative border-b border-bone/25 first:border-t">
      <motion.span
        aria-hidden="true"
        className="absolute top-0 bottom-0 -left-3.5 hidden w-[3px] origin-top bg-brand-strong sm:block"
        initial={false}
        animate={{ scaleY: isOpen ? 1 : 0 }}
        transition={{ duration: 0.45, ease }}
      />
      <summary
        onClick={(e) => {
          e.preventDefault()
          onToggle()
        }}
        className="flex cursor-pointer list-none items-center justify-between gap-4 py-6 text-lg font-semibold transition-colors hover:text-rose focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose [&::-webkit-details-marker]:hidden"
      >
        {item.question}
        <span aria-hidden="true" className="relative size-5 shrink-0">
          <span className="absolute inset-x-px top-[9px] h-0.5 bg-current" />
          <motion.span
            className="absolute inset-x-px top-[9px] h-0.5 bg-current"
            initial={false}
            animate={{ rotate: isOpen ? 0 : 90 }}
            transition={{ duration: 0.3, ease }}
          />
        </span>
      </summary>
      <div ref={bodyRef} className="overflow-hidden">
        <p className="max-w-xl pr-10 pb-6 text-ink-soft">{item.answer}</p>
      </div>
    </details>
  )
}

export default function Faq() {
  const [openIndex, setOpenIndex] = useState(null)

  return (
    <section id="faq">
      <Container className="grid gap-12 py-16 sm:py-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16 lg:py-28">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <SplitWords as="h2" text="Common questions" className="text-4xl leading-[1.02] sm:text-5xl lg:text-6xl" />
        </div>
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '0px 0px -8% 0px' }}
          transition={{ duration: 0.8, delay: 0.1, ease }}
        >
          {faqs.map((item, i) => (
            <Item
              key={item.question}
              item={item}
              isOpen={openIndex === i}
              onToggle={() => setOpenIndex(openIndex === i ? null : i)}
            />
          ))}
        </motion.div>
      </Container>
    </section>
  )
}
