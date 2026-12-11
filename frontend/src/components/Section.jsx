import Container from './Container'

const tones = {
  paper: '',
  white: 'border-y border-line bg-white',
  soft: 'bg-brand-soft',
}

export default function Section({ id, tone = 'paper', children }) {
  return (
    <section id={id} className={tones[tone]}>
      <Container className="py-16 sm:py-24">{children}</Container>
    </section>
  )
}

export function SectionHeading({ title, intro, introClassName = 'text-ink-soft' }) {
  return (
    <div className="max-w-xl">
      <h2 className="text-3xl sm:text-4xl">{title}</h2>
      {intro && <p className={`mt-4 text-lg ${introClassName}`}>{intro}</p>}
    </div>
  )
}
