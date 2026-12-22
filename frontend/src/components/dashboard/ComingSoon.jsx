import { motion } from 'motion/react'
import Rise from '../fx/Rise'
import SplitWords from '../fx/SplitWords'
import TextLink from '../TextLink'

// A placeholder page. It says what is planned and is clear that nothing works yet.
export default function ComingSoon({ title, intro, listTitle, items, ordered = false }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <SplitWords as="h1" text={title} className="text-4xl sm:text-6xl" />
        <motion.span
          initial={{ opacity: 0, scale: 0.7 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: 'spring', stiffness: 300, damping: 16, delay: 0.5 }}
          className="border border-rose/50 px-3 py-1 font-mono text-xs tracking-[0.09em] text-rose uppercase"
        >
          Not available yet
        </motion.span>
      </div>
      <motion.p
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, delay: 0.25, ease: [0.2, 0.8, 0.2, 1] }}
        className="mt-3 max-w-prose text-lg text-ink-soft"
      >
        {intro}
      </motion.p>

      <Rise as="section" className="mt-8 border border-line border-t-2 border-t-maroon bg-surface p-6 sm:p-8">
        <h2 className="text-2xl">{listTitle}</h2>
        {ordered ? (
          <ol className="mt-5 space-y-4">
            {items.map((item, index) => (
              <Rise as="li" key={item} delay={index * 0.08} y={14} className="flex gap-4">
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center bg-brand font-mono text-sm text-bone"
                >
                  {index + 1}
                </span>
                <span className="pt-1">{item}</span>
              </Rise>
            ))}
          </ol>
        ) : (
          <ul className="mt-5 list-disc space-y-2 pl-5 marker:text-rose">
            {items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        )}
      </Rise>

      <p className="mt-6 text-sm">
        <TextLink to="/dashboard">Back to overview</TextLink>
      </p>
    </>
  )
}
