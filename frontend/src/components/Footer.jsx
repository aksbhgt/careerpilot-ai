import { navLinks } from '../lib/navLinks'
import { LEGAL_PATHS } from '../lib/legalConsent'
import Container from './Container'
import Logo from './Logo'

const year = new Date().getFullYear()

export default function Footer() {
  return (
    <footer className="border-t-[6px] border-maroon bg-paper">
      <Container className="flex flex-col gap-8 py-10 md:flex-row md:justify-between">
        <div className="max-w-xs">
          <Logo />
          <p className="mt-3 text-sm text-ink-soft">
            Resume and interview help for students and freshers in India.
          </p>
        </div>

        <nav aria-label="Footer" className="flex flex-wrap gap-x-8 gap-y-3 text-sm">
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-md text-ink-soft transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose"
            >
              {link.label}
            </a>
          ))}
          <a
            href={LEGAL_PATHS.privacy}
            className="rounded-md text-ink-soft transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose"
          >
            Privacy Policy
          </a>
          <a
            href={LEGAL_PATHS.terms}
            className="rounded-md text-ink-soft transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose"
          >
            Terms of Service
          </a>
        </nav>
      </Container>

      <div className="border-t border-line">
        <Container className="py-5 text-xs text-ink-soft">
          © {year} CareerPilot AI. AI suggestions can be wrong, so check every
          line before you send your resume.
        </Container>
      </div>
    </footer>
  )
}
