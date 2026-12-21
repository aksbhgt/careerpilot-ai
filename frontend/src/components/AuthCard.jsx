import Container from './Container'

export default function AuthCard({ title, subtitle, footer, children }) {
  return (
    <Container className="py-12 sm:py-20">
      <div className="mx-auto max-w-md">
        <h1 className="text-3xl">{title}</h1>
        {subtitle && <p className="mt-2 text-ink-soft">{subtitle}</p>}
        <div className="mt-8 rounded-2xl border border-line bg-surface p-6 shadow-[0_1px_2px_rgba(15,27,61,0.05),0_20px_40px_-24px_rgba(15,27,61,0.18)] sm:p-8">
          {children}
        </div>
        {footer && <p className="mt-6 text-sm text-ink-soft">{footer}</p>}
      </div>
    </Container>
  )
}
