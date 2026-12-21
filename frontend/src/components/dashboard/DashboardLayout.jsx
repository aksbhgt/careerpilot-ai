import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { AnimatePresence, motion, useScroll, useSpring } from 'motion/react'
import { useMe } from '../../hooks/useMe'
import { useProfile } from '../../hooks/useProfile'
import Logo from '../Logo'
import SidebarContent from './SidebarContent'

const skipLink =
  'sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:bg-brand focus:px-4 focus:py-2 focus:text-sm focus:text-white'

// Desktop: fixed sidebar. Tablet and phone: top bar with a menu that holds the same links.
// Account and profile data are loaded once here and shared with the dashboard.
export default function DashboardLayout() {
  const meState = useMe()
  const profileState = useProfile()
  const dashboardState = { meState, profileState, updateProfile: profileState.updateProfile }
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  const { pathname } = useLocation()
  const { scrollYProgress } = useScroll()
  const progress = useSpring(scrollYProgress, { stiffness: 140, damping: 28 })

  // Escape closes the mobile menu.
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event) => event.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open])

  // Each page starts at the top.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <div className="min-h-screen">
      <a href="#dashboard-main" className={skipLink}>
        Skip to content
      </a>

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-surface lg:flex">
        <div className="flex h-16 items-center px-5">
          <Logo to="/dashboard" label="CareerPilot AI dashboard" />
        </div>
        <SidebarContent meState={meState} profileState={profileState} group="desktop" />
      </aside>

      <header className="sticky top-0 z-40 border-b border-line bg-paper/85 backdrop-blur lg:hidden">
        <div className="flex h-16 items-center justify-between px-4 sm:px-6">
          <Logo to="/dashboard" label="CareerPilot AI dashboard" />
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center text-ink hover:bg-maroon/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            aria-controls="dashboard-menu"
            onClick={() => setOpen(!open)}
          >
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" aria-hidden="true">
              <motion.path
                animate={{ d: open ? 'M6 6l12 12' : 'M4 7h16' }}
                transition={{ duration: 0.25 }}
              />
              <motion.path animate={{ opacity: open ? 0 : 1 }} transition={{ duration: 0.15 }} d="M4 12h16" />
              <motion.path
                animate={{ d: open ? 'M18 6L6 18' : 'M4 17h16' }}
                transition={{ duration: 0.25 }}
              />
            </svg>
          </button>
        </div>
        <motion.span
          aria-hidden="true"
          style={{ scaleX: progress }}
          className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-rose"
        />
        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              id="dashboard-menu"
              key="menu"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }}
              className="max-h-[calc(100vh-4rem)] overflow-y-auto border-t border-line bg-surface"
            >
              <div className="pt-3">
                <SidebarContent meState={meState} profileState={profileState} onNavigate={close} group="mobile" />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <main id="dashboard-main" className="lg:pl-64">
        <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8 sm:py-10 lg:px-10 lg:py-12">
          <motion.div
            key={pathname}
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: [0.2, 0.8, 0.2, 1] }}
          >
            <Outlet context={dashboardState} />
          </motion.div>
        </div>
      </main>
    </div>
  )
}
