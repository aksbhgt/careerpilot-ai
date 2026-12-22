import Container from './Container'

const tones = {
  paper: '',
  white: 'border-y border-line bg-surface',
  soft: 'bg-maroon',
}

export default function Section({ id, tone = 'paper', children }) {
  return (
    <section id={id} className={tones[tone]}>
      <Container className="py-16 sm:py-24 lg:py-28">{children}</Container>
    </section>
  )
}

export function SectionHeading({ title, intro, introClassName = 'text-ink-soft' }) {
  return (
    <div className="max-w-xl">
      <h2 className="text-4xl leading-[1.02] sm:text-5xl lg:text-6xl">{title}</h2>
      {intro && <p className={`mt-5 text-lg ${introClassName}`}>{intro}</p>}
    </div>
  )
}