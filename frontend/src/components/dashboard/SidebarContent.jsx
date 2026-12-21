import { motion } from 'motion/react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { dashboardNav } from '../../lib/dashboardNav'
import Button from '../Button'
import NavIcon from './NavIcon'

const ease = [0.2, 0.8, 0.2, 1]

// Used twice: in the fixed desktop sidebar and inside the mobile menu panel.
// The maroon marker slides between links (shared layoutId); each instance gets its own group.
export default function SidebarContent({ meState, profileState, onNavigate = () => {}, group = 'side' }) {
  const { signOut } = useAuth()
  const navigate = useNavigate()

  const fullName = profileState.profile.full_name.trim()
  // The email shown here comes from the backend response, not from the browser's own copy.
  const email = meState.status === 'ready' ? meState.me.email : null
  const emailLine =
    meState.status === 'ready' ? email : meState.status === 'loading' ? 'Loading…' : 'Account unavailable'
  const initial = (fullName || email || 'U').charAt(0).toUpperCase()

  async function handleLogout() {
    await signOut()
    onNavigate()
    navigate('/')
  }

  return (
    <div className="flex flex-1 flex-col px-3 pb-4">
      <nav aria-label="Dashboard" className="flex flex-col gap-1">
        {dashboardNav.map((item, i) => (
          <motion.div
            key={item.to}
            initial={{ opacity: 0, x: -18 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.55, delay: 0.1 + i * 0.07, ease }}
          >
            <NavLink
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className="group relative flex h-12 items-center gap-3 px-3 font-mono text-xs tracking-[0.09em] text-ink-soft uppercase transition-colors duration-200 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose aria-[current=page]:text-ink"
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId={`nav-active-${group}`}
                      aria-hidden="true"
                      className="absolute inset-0 border-l-[3px] border-rose bg-maroon/45"
                      transition={{ type: 'spring', stiffness: 380, damping: 34 }}
                    />
                  )}
                  <span className="relative z-10 transition-transform duration-200 group-hover:translate-x-0.5">
                    <NavIcon d={item.icon} />
                  </span>
                  <span className="relative z-10 transition-transform duration-200 group-hover:translate-x-0.5">
                    {item.label}
                  </span>
                </>
              )}
            </NavLink>
          </motion.div>
        ))}
      </nav>

      <div className="mt-6 border-t border-line pt-4 lg:mt-auto">
        <div className="flex items-center gap-3 px-1">
          <span
            aria-hidden="true"
            className="flex size-10 shrink-0 items-center justify-center bg-brand font-display text-lg font-bold text-bone"
          >
            {initial}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{fullName || 'Your account'}</p>
            <p className="truncate text-xs text-ink-soft">{emailLine}</p>
          </div>
        </div>
        <Button variant="secondary" className="mt-3 w-full" onClick={handleLogout}>
          Log out
        </Button>
      </div>
    </div>
  )
}
