import { useEffect, useState } from 'react'
import { Outlet } from 'react-router-dom'
import { useMe } from '../../hooks/useMe'
import { useProfile } from '../../hooks/useProfile'
import Logo from '../Logo'
import SidebarContent from './SidebarContent'

// Desktop: fixed sidebar. Tablet and phone: top bar with a menu that holds the same links.
// Account and profile data are loaded once here and shared with the dashboard.
export default function DashboardLayout() {
  const meState = useMe()
  const profileState = useProfile()
  const dashboardState = { meState, profileState, updateProfile: profileState.updateProfile }
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)

  // Escape closes the mobile menu.
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event) => event.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open])

  return (
    <div className="min-h-screen">
      <a
        href="#dashboard-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-brand focus:px-4 focus:py-2 focus:text-sm focus:text-white"
      >
        Skip to content
      </a>

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-surface lg:flex">
        <div className="flex h-16 items-center px-5">
          <Logo to="/dashboard" label="CareerPilot AI dashboard" />
        </div>
        <SidebarContent meState={meState} profileState={profileState} />
      </aside>

      <header className="sticky top-0 z-40 border-b border-line bg-paper/85 backdrop-blur lg:hidden">
        <div className="flex h-16 items-center justify-between px-4 sm:px-6">
          <Logo to="/dashboard" label="CareerPilot AI dashboard" />
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-lg text-ink hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            aria-controls="dashboard-menu"
            onClick={() => setOpen(!open)}
          >
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
        {open && (
          <div
            id="dashboard-menu"
            className="animate-menu-in max-h-[calc(100vh-4rem)] overflow-y-auto border-t border-line bg-surface pt-3"
          >
            <SidebarContent meState={meState} profileState={profileState} onNavigate={close} />
          </div>
        )}
      </header>

      <main id="dashboard-main" className="lg:pl-64">
        <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8 sm:py-10 lg:px-10 lg:py-12">
          <Outlet context={dashboardState} />
        </div>
      </main>
    </div>
  )
}
