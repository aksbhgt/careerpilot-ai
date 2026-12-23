import { Link, useOutletContext } from 'react-router-dom'
import { motion } from 'motion/react'
import AccountPanel from '../../components/dashboard/AccountPanel'
import NavIcon from '../../components/dashboard/NavIcon'
import Rise from '../../components/fx/Rise'
import SplitWords from '../../components/fx/SplitWords'
import Tilt from '../../components/fx/Tilt'
import { dashboardNav } from '../../lib/dashboardNav'
import {
  dailyGreetingEmoji,
  formatCourse,
  formatJobRole,
  timeBasedGreeting,
} from '../../lib/profile'

const eyebrow = 'font-mono text-xs tracking-[0.09em] text-ink-soft uppercase'

export default function Overview() {
  const { meState, profileState } = useOutletContext()
  const { profile } = profileState
  const greeting = `${timeBasedGreeting()}${profile.full_name ? `, ${profile.full_name}` : ''}`

  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <SplitWords as="h1" text={greeting} className="text-4xl sm:text-6xl" />
        <motion.span
          aria-hidden="true"
          className="inline-block origin-[70%_70%] text-4xl sm:text-5xl"
          initial={{ opacity: 0, scale: 0.4, rotate: 0 }}
          animate={{ opacity: 1, scale: 1, rotate: [0, 16, -10, 14, -6, 0] }}
          transition={{ opacity: { duration: 0.3, delay: 0.6 }, scale: { duration: 0.5, delay: 0.6, type: 'spring' }, rotate: { duration: 1.4, delay: 1 } }}
        >
          {dailyGreetingEmoji()}
        </motion.span>
      </div>
      <motion.p
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, delay: 0.3, ease: [0.2, 0.8, 0.2, 1] }}
        className="mt-3 max-w-prose text-lg text-ink-soft"
      >
        Manage your resumes, review saved interview sessions, and update your account. Your next opportunity starts
        with consistent preparation. Keep building your career profile!
      </motion.p>

      <Rise className="mt-8">
        <AccountPanel state={meState} onRetry={meState.retry} showAccountId={false} />
      </Rise>

      <Rise
        as="section"
        delay={0.08}
        aria-labelledby="profile-summary-heading"
        aria-busy={profileState.status === 'loading'}
        className="mt-6 border border-line border-t-2 border-t-maroon bg-surface p-6 sm:p-8"
      >
        <h2 id="profile-summary-heading" className="text-2xl">
          Your profile
        </h2>
        {profileState.status === 'loading' && (
          <div role="status" aria-live="polite">
            <p className="mt-4 text-ink-soft">{profileState.slow ? 'Waking up CareerPilot. This usually takes a moment.' : 'Loading your profile…'}</p>
            <div aria-hidden="true" className="mt-4 space-y-3">
              <div className="h-4 w-2/3 animate-pulse bg-line" />
              <div className="h-4 w-full animate-pulse bg-line" />
            </div>
            <div aria-hidden="true" className="mt-4 h-1 overflow-hidden bg-line">
              <motion.div
                className="h-full w-1/3 bg-brand"
                animate={{ x: ['-100%', '320%'] }}
                transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
              />
            </div>
            {profileState.slow && (
              <p className="mt-3 text-sm text-ink-soft">Your session is safe. We&apos;ll load your profile automatically as soon as the server is ready.</p>
            )}
          </div>
        )}
        {profileState.status === 'error' && (
          <div className="mt-4">
            <p className="text-sm text-red-300">Your saved profile is unavailable.</p>
            <button
              type="button"
              className="mt-3 text-sm font-medium text-rose underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose"
              onClick={profileState.retry}
            >
              Try again
            </button>
          </div>
        )}
        {profileState.status === 'ready' && (
          <dl className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <dt className={eyebrow}>Course</dt>
              <dd className="mt-1 font-display text-xl">{formatCourse(profile.course) || 'Not set'}</dd>
            </div>
            <div>
              <dt className={eyebrow}>Interested job role</dt>
              <dd className="mt-1 font-display text-xl">{formatJobRole(profile.interested_job_role) || 'Not set'}</dd>
            </div>
          </dl>
        )}
      </Rise>

      <Rise as="h2" className="mt-12 text-3xl">Your tools</Rise>
      <ul className="mt-5 grid gap-4 md:grid-cols-3">
        {dashboardNav
          .filter((item) => item.card)
          .map((item, i) => (
            <Rise as="li" key={item.to} delay={i * 0.1}>
              <Tilt max={6} className="h-full">
                <Link
                  to={item.to}
                  className="group relative flex h-full flex-col overflow-hidden border border-line bg-surface p-5 transition-colors duration-300 hover:border-rose focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose after:absolute after:top-3 after:right-4 after:text-rose after:opacity-0 after:transition-all after:duration-300 after:content-['↗'] hover:after:-translate-y-0.5 hover:after:translate-x-0.5 hover:after:opacity-100"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 origin-bottom scale-y-0 bg-maroon/40 transition-transform duration-500 ease-out group-hover:scale-y-100"
                  />
                  <span className="relative flex size-11 items-center justify-center bg-brand text-bone transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110">
                    <NavIcon d={item.icon} />
                  </span>
                  <h3 className="relative mt-4 text-xl">{item.title}</h3>
                  <p className="relative mt-2 flex-1 text-sm text-ink-soft">{item.description}</p>
                  <span className="relative mt-4 self-start border border-rose/40 px-2 py-1 font-mono text-[11px] tracking-[0.09em] text-rose uppercase">
                    {item.ready ? 'Available' : 'Coming soon'}
                  </span>
                </Link>
              </Tilt>
            </Rise>
          ))}
      </ul>
    </>
  )
}
