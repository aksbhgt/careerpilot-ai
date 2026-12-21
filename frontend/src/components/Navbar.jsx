import { useEffect, useState } from 'react'
import { motion, useMotionValueEvent, useScroll, useSpring } from 'motion/react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { navLinks } from '../lib/navLinks'
import Button from './Button'
import Container from './Container'
import Logo from './Logo'

const linkClass =
  'font-mono text-xs uppercase tracking-[0.09em] text-ink-soft transition-colors hover:text-ink ' +
  'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-rose'

// Login, signup, dashboard and logout buttons. `mobile` stacks them full width.
function AuthActions({ mobile = false, onDone = () => {} }) {
  const { session, loading, signOut } = useAuth()
  const navigate = useNavigate()
  const size = mobile ? 'lg' : 'md'

  if (loading) return null

  if (session) {
    const handleLogout = async () => {
      await signOut()
      onDone()
      navigate('/')
    }
    return (
      <>
        <Button to="/dashboard" size={size} variant={mobile ? 'primary' : 'ghost'} onClick={onDone}>
          Dashboard
        </Button>
        <Button size={size} variant="secondary" onClick={handleLogout}>
          Log out
        </Button>
      </>
    )
  }

  return mobile ? (
    <>
      <Button to="/signup" size={size} onClick={onDone}>
        Get started
      </Button>
      <Button to="/login" size={size} variant="secondary" onClick={onDone}>
        Log in
      </Button>
    </>
  ) : (
    <>
      <Button to="/login" variant="ghost">
        Log in
      </Button>
      <Button to="/signup">Get started</Button>
    </>
  )
}

export default function Navbar() {
  const [open, setOpen] = useState(false)
  const [hidden, setHidden] = useState(false)
  const close = () => setOpen(false)

  // A thin line along the bottom of the bar fills as you scroll down the page.
  const { scrollY, scrollYProgress } = useScroll()
  const progress = useSpring(scrollYProgress, { stiffness: 140, damping: 28, mass: 0.4 })

  // The bar slides away while you scroll down and comes back when you scroll up.
  useMotionValueEvent(scrollY, 'change', (y) => {
    const previous = scrollY.getPrevious() ?? 0
    setHidden(y > previous && y > 240)
  })

  // Escape closes the mobile menu.
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event) => event.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open])

  return (
    <motion.header
      animate={{ y: hidden && !open ? '-101%' : '0%' }}
      transition={{ duration: 0.4, ease: [0.2, 0.8, 0.2, 1] }}
      onFocusCapture={() => setHidden(false)}
      className="sticky top-0 z-40 border-b border-line bg-paper/85 backdrop-blur"
    >
      <motion.div
        aria-hidden="true"
        style={{ scaleX: progress }}
        className="absolute inset-x-0 -bottom-px h-0.5 origin-left bg-rose"
      />
      <Container className="flex h-16 items-center justify-between gap-6">
        <Logo />

        <nav aria-label="Main" className="hidden items-center gap-7 md:flex">
          {navLinks.map((link) => (
            <a key={link.href} href={link.href} className={linkClass}>
              {link.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <AuthActions />
        </div>

        <button
          type="button"
          className="inline-flex size-11 items-center justify-center rounded-lg text-ink hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose md:hidden"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="mobile-menu"
          onClick={() => setOpen(!open)}
        >
          <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
        </button>
      </Container>

      {open && (
        <div id="mobile-menu" className="animate-menu-in border-t border-line bg-paper md:hidden">
          <Container className="flex flex-col py-3">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={close}
                className="flex h-12 items-center border-b border-line text-base font-medium text-ink last:border-b-0"
              >
                {link.label}
              </a>
            ))}
            <div className="mt-4 flex flex-col gap-2 pb-2">
              <AuthActions mobile onDone={close} />
            </div>
          </Container>
        </div>
      )}
    </motion.header>
  )
}
