import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { dashboardNav } from '../../lib/dashboardNav'
import Button from '../Button'
import NavIcon from './NavIcon'

// Used twice: in the fixed desktop sidebar and inside the mobile menu panel.
export default function SidebarContent({ meState, onNavigate = () => {} }) {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()

  const fullName = user?.user_metadata?.full_name?.trim()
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
        {dashboardNav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className="flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium text-ink-soft transition-colors hover:bg-brand-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand aria-[current=page]:bg-brand-soft aria-[current=page]:text-brand-strong"
          >
            <NavIcon d={item.icon} />
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="mt-6 border-t border-line pt-4 lg:mt-auto">
        <div className="flex items-center gap-3 px-1">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft font-display font-semibold text-brand-strong"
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
