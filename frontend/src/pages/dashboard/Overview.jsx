import { Link, useOutletContext } from 'react-router-dom'
import AccountPanel from '../../components/dashboard/AccountPanel'
import NavIcon from '../../components/dashboard/NavIcon'
import { dashboardNav } from '../../lib/dashboardNav'
import {
  dailyGreetingEmoji,
  formatCourse,
  formatJobRole,
  timeBasedGreeting,
} from '../../lib/profile'

export default function Overview() {
  const { meState, profileState } = useOutletContext()
  const { profile } = profileState

  return (
    <>
      <h1 className="text-3xl sm:text-4xl">
        {timeBasedGreeting()}
        {profile.full_name ? `, ${profile.full_name}` : ''}
        <span className="ml-2" aria-hidden="true">
          {dailyGreetingEmoji()}
        </span>
      </h1>
      <p className="mt-3 max-w-prose text-lg text-ink-soft">
        Manage your resumes, review saved interview sessions, and update your account. Your next opportunity starts
        with consistent preparation. Keep building your career profile!
      </p>

      <div className="mt-8">
        <AccountPanel state={meState} onRetry={meState.retry} showAccountId={false} />
      </div>

      <section
        aria-labelledby="profile-summary-heading"
        aria-busy={profileState.status === 'loading'}
        className="mt-6 rounded-2xl border border-line bg-surface p-6 sm:p-8"
      >
        <h2 id="profile-summary-heading" className="text-xl">
          Your profile
        </h2>
        {profileState.status === 'loading' && (
          <p role="status" className="mt-4 text-ink-soft">Loading your profile…</p>
        )}
        {profileState.status === 'error' && (
          <div className="mt-4">
            <p className="text-sm text-red-300">Your saved profile is unavailable.</p>
            <button
              type="button"
              className="mt-3 text-sm font-medium text-rose underline underline-offset-4"
              onClick={profileState.retry}
            >
              Try again
            </button>
          </div>
        )}
        {profileState.status === 'ready' && (
          <dl className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-sm font-medium text-ink-soft">Course</dt>
              <dd className="mt-1">{formatCourse(profile.course) || 'Not set'}</dd>
            </div>
            <div>
              <dt className="text-sm font-medium text-ink-soft">Interested job role</dt>
              <dd className="mt-1">{formatJobRole(profile.interested_job_role) || 'Not set'}</dd>
            </div>
          </dl>
        )}
      </section>

      <h2 className="mt-12 text-2xl">Your tools</h2>
      <ul className="mt-5 grid gap-4 md:grid-cols-3">
        {dashboardNav
          .filter((item) => item.card)
          .map((item) => (
            <li key={item.to}>
              <Link
                to={item.to}
                className="flex h-full flex-col rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose"
              >
                <span className="flex size-10 items-center justify-center rounded-lg bg-brand-soft text-rose">
                  <NavIcon d={item.icon} />
                </span>
                <h3 className="mt-4 text-lg">{item.title}</h3>
                <p className="mt-2 flex-1 text-sm text-ink-soft">{item.description}</p>
                <span className="mt-4 self-start rounded-full bg-brand-soft px-2.5 py-1 text-xs font-medium text-rose">
                  {item.ready ? 'Available' : 'Coming soon'}
                </span>
              </Link>
            </li>
          ))}
      </ul>
    </>
  )
}
