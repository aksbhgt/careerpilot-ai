import { Fragment, useRef } from 'react'
import { motion, useInView } from 'motion/react'

const ease = [0.2, 0.8, 0.2, 1]

// A heading whose words rise into place when it scrolls into view.
// The text is unchanged; screen readers get it from aria-label.
export default function SplitWords({ text, as: Tag = 'h2', className = '', delay = 0 }) {
  const ref = useRef(null)
  // Watch the heading itself: the words start clipped, so they can't report being in view.
  const inView = useInView(ref, { once: true, margin: '0px 0px -10% 0px' })

  return (
    <Tag ref={ref} className={className} aria-label={text}>
      {text.split(' ').map((word, i) => (
        <Fragment key={i}>
          <span aria-hidden="true" className="-mb-[0.16em] inline-block overflow-hidden pb-[0.16em] align-bottom">
            <motion.span
              className="inline-block"
              initial={{ y: '125%' }}
              animate={{ y: inView ? 0 : '125%' }}
              transition={{ duration: 0.85, delay: delay + i * 0.06, ease }}
            >
              {word}
            </motion.span>
          </span>{' '}
        </Fragment>
      ))}
    </Tag>
  )
}
