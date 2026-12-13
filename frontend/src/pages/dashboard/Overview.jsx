import { Link, useOutletContext } from 'react-router-dom'
import AccountPanel from '../../components/dashboard/AccountPanel'
import NavIcon from '../../components/dashboard/NavIcon'
import { useAuth } from '../../hooks/useAuth'
import { dashboardNav } from '../../lib/dashboardNav'

export default function Overview() {
  const meState = useOutletContext()
  const { user } = useAuth()
  const firstName = user?.user_metadata?.full_name?.trim().split(/\s+/)[0]

  return (
    <>
      <h1 className="text-3xl sm:text-4xl">{firstName ? `Welcome, ${firstName}` : 'Welcome'}</h1>
      <p className="mt-3 max-w-prose text-lg text-ink-soft">
        Your account is ready. You can upload and manage resumes now. The other tools are still being built.
      </p>

      <div className="mt-8">
        <AccountPanel state={meState} onRetry={meState.retry} />
      </div>

      <h2 className="mt-12 text-2xl">Your tools</h2>
      <ul className="mt-5 grid gap-4 md:grid-cols-3">
        {dashboardNav
          .filter((item) => item.card)
          .map((item) => (
            <li key={item.to}>
              <Link
                to={item.to}
                className="flex h-full flex-col rounded-2xl border border-line bg-white p-5 transition-colors hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                <span className="flex size-10 items-center justify-center rounded-lg bg-brand-soft text-brand-strong">
                  <NavIcon d={item.icon} />
                </span>
                <h3 className="mt-4 text-lg">{item.title}</h3>
                <p className="mt-2 flex-1 text-sm text-ink-soft">{item.description}</p>
                <span className="mt-4 self-start rounded-full bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand-strong">
                  {item.ready ? 'Available' : 'Coming soon'}
                </span>
              </Link>
            </li>
          ))}
      </ul>
    </>
  )
}
