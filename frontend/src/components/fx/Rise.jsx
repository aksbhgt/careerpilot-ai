import { motion } from 'motion/react'

// Fades and lifts its children into place when scrolled into view (once).
export default function Rise({ children, delay = 0, y = 22, as = 'div', className, ...rest }) {
  const Tag = motion[as]
  return (
    <Tag
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -8% 0px' }}
      transition={{ duration: 0.6, delay, ease: [0.2, 0.8, 0.2, 1] }}
      className={className}
      {...rest}
    >
      {children}
    </Tag>
  )
}
