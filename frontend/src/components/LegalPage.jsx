import Container from './Container'
import { LEGAL_POLICY_VERSION } from '../lib/legalConsent'

export default function LegalPage({ title, introduction, children }) {
  return (
    <Container size="narrow" className="py-12 sm:py-20">
      <article>
        <p className="text-sm font-medium text-brand-strong">
          Effective 18 December 2026 · Version {LEGAL_POLICY_VERSION}
        </p>
        <h1 className="mt-3 text-3xl sm:text-4xl">{title}</h1>
        <p className="mt-4 text-lg leading-8 text-ink-soft">{introduction}</p>
        <div className="mt-10 space-y-8">{children}</div>
      </article>
    </Container>
  )
}

export function LegalSection({ title, children }) {
  return (
    <section>
      <h2 className="text-xl sm:text-2xl">{title}</h2>
      <div className="mt-3 space-y-3 leading-7 text-ink-soft">{children}</div>
    </section>
  )
}
