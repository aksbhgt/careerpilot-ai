import { useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { useAuth } from '../../hooks/useAuth'
import { errorMessage } from '../../lib/api'
import Alert from '../Alert'
import Button from '../Button'

function Row({ label, children }) {
  return (
    <div className="grid gap-1 border-t border-line py-4 first:border-t-0 first:pt-0 sm:grid-cols-[9rem_1fr] sm:gap-4">
      <dt className="font-mono text-xs tracking-[0.09em] text-ink-soft uppercase sm:pt-1">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  )
}

// Shows the account details returned by GET /api/me, with a clear state for every outcome.
export default function AccountPanel({ state, onRetry, showAccountId = true }) {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const { status, me, error, slow } = state

  const sessionProblem = error?.code === 'unauthorized' || error?.code === 'not_signed_in'
  const showVerificationStatus = status === 'ready' && user && user.id === me.id
  const isEmailVerified = Boolean(user?.email_confirmed_at)

  async function handleLoginAgain() {
    await signOut()
    navigate('/login')
  }

  return (
    <section
      aria-labelledby="account-heading"
      aria-busy={status === 'loading'}
      className="border border-line border-t-2 border-t-maroon bg-surface p-6 sm:p-8"
    >
      <h2 id="account-heading" className="text-2xl">
        Your account
      </h2>

      {status === 'loading' && (
        <div role="status" aria-live="polite" className="mt-5">
          <p className="text-ink-soft">{slow ? 'Waking up CareerPilot. This usually takes a moment.' : 'Loading your account…'}</p>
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
          {slow && (
            <p className="mt-3 text-sm text-ink-soft">
              Your session is safe. We&apos;ll load your account automatically as soon as the server is ready.
            </p>
          )}
        </div>
      )}

      {status === 'ready' && (
        <>
          <dl className="mt-5">
            <Row label="Email">
              <div className="flex flex-wrap items-center gap-2">
                <span className="break-all">{me.email}</span>
                {showVerificationStatus && (
                  <motion.span
                    initial={{ opacity: 0, scale: 0.6 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ type: 'spring', stiffness: 380, damping: 18, delay: 0.4 }}
                    className={`inline-flex items-center border px-2 py-0.5 font-mono text-[11px] font-medium tracking-[0.08em] uppercase ${
                      isEmailVerified
                        ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-200'
                        : 'border-maroon bg-maroon/35 text-rose'
                    }`}
                  >
                    {isEmailVerified ? 'Verified' : 'Unverified'}
                  </motion.span>
                )}
              </div>
            </Row>
            {showAccountId && (
              <Row label="Account ID">
                <span className="font-mono text-sm break-all">{me.id}</span>
              </Row>
            )}
          </dl>
          <p className="mt-5 text-sm text-ink-soft">Confirmed by our server from your login.</p>
        </>
      )}

      {status === 'error' && (
        <div className="mt-5">
          {sessionProblem ? (
            <>
              <Alert>Your session has expired or is no longer valid. Log in again to continue.</Alert>
              <Button className="mt-4" onClick={handleLoginAgain}>
                Log in again
              </Button>
            </>
          ) : (
            <>
              <Alert>{errorMessage(error)}</Alert>
              <Button variant="secondary" className="mt-4" onClick={onRetry}>
                Try again
              </Button>
            </>
          )}
        </div>
      )}
    </section>
  )
}
