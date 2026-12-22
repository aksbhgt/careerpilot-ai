import { api } from '../../lib/api'
import { useRef, useState } from 'react'
import { useAuth } from '../../hooks/useAuth'
import {
  clearDismissedEmailChange,
  dismissEmailChange,
  emailChangeErrorMessage,
  getEmailVerificationState,
  isEmailChangeDismissed,
  normalizeOtp,
  OTP_MAX_LENGTH,
  runEmailChangeRequest,
  runEmailChangeVerification,
  validateNewEmail,
  validateOtp,
} from '../../lib/emailChange'
import Alert from '../Alert'
import Button from '../Button'
import Field from '../Field'

function StatusBadge({ tone = 'neutral', children }) {
  const styles = {
    verified: 'border-emerald-400/40 bg-emerald-500/10 text-emerald-200',
    pending: 'border-maroon bg-maroon/35 text-rose',
    neutral: 'border-line bg-surface-raised text-ink-soft',
  }
  return (
    <span
      className={`inline-flex items-center border px-2.5 py-0.5 font-mono text-[11px] font-medium tracking-[0.08em] uppercase ${styles[tone]}`}
    >
      {children}
    </span>
  )
}

function OtpStepForm({
  label,
  email,
  value,
  onChange,
  onSubmit,
  busy,
  confirmed,
  error,
  disabled,
}) {
  const otpValidation = validateOtp(value)
  const canSubmit = !disabled && !busy && !confirmed && otpValidation.valid

  return (
    <form onSubmit={onSubmit} className="border border-line bg-paper/60 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-xs tracking-[0.08em] text-ink-soft uppercase">{label}</p>
        {confirmed && <StatusBadge tone="verified">Confirmed</StatusBadge>}
      </div>
      <p className="mt-1 break-all text-sm text-ink">{email}</p>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <Field
            label="Verification code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={OTP_MAX_LENGTH}
            placeholder="6-digit code"
            value={value}
            disabled={disabled || busy || confirmed}
            aria-invalid={Boolean(error)}
            onChange={(event) => onChange(normalizeOtp(event.target.value))}
          />
        </div>
        <Button type="submit" disabled={!canSubmit} className="sm:h-12 sm:min-w-[9.5rem]">
          {confirmed ? 'Confirmed' : busy ? 'Verifying…' : 'Verify code'}
        </Button>
      </div>

      {error && (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      )}
    </form>
  )
}

export default function EmailChangeSection({ meState }) {
  const { user, requestEmailChange, verifyEmailChangeOtp, refreshSession } = useAuth()
  const emailState = getEmailVerificationState(user)

  // Active email comes strictly from GET /api/me; Supabase user provides verification status
  // and pending email metadata (never displayed as the active email).
  const activeDisplayEmail =
    meState.status === 'ready'
      ? meState.me.email
      : meState.status === 'loading'
        ? 'Loading…'
        : 'Account unavailable'
  const currentEmailForAuth = emailState.activeEmail ?? (meState.status === 'ready' ? meState.me.email : '')
  const identityMatched = Boolean(user && meState.status === 'ready' && user.id === meState.me.id)
  const [welcomeEmailWarning, setWelcomeEmailWarning] = useState(false)
const [welcomeEmailBusy, setWelcomeEmailBusy] = useState(false)
  const [newEmail, setNewEmail] = useState('')
  const [requestBusy, setRequestBusy] = useState(false)
  const [requestError, setRequestError] = useState(null)
  const [requestNotice, setRequestNotice] = useState('')
  const [returnedPendingEmail, setReturnedPendingEmail] = useState(null)
  const [verifySuccess, setVerifySuccess] = useState('')
  const [verifyNotice, setVerifyNotice] = useState('')
  const [refreshWarning, setRefreshWarning] = useState(false)
  const [cancelBusy, setCancelBusy] = useState(false)

  const [currentOtp, setCurrentOtp] = useState('')
  const [newOtp, setNewOtp] = useState('')
  const [verifyingStep, setVerifyingStep] = useState(null) // 'current' | 'new' | null
  const [confirmedState, setConfirmedState] = useState({ forEmail: null, current: false, next: false })
  const [stepErrors, setStepErrors] = useState({ current: null, next: null })

  const requestInFlight = useRef(false)
  const verifyInFlight = useRef(false)

  // Only treat an email as pending when Supabase returned it on user.new_email.
  // A locally dismissed pending request stays hidden only for the same pending email+request timestamp.
  const serverPendingEmail = emailState.pendingEmail
  const localDismissed =
    Boolean(serverPendingEmail) &&
    isEmailChangeDismissed(
      typeof window !== 'undefined' ? window.localStorage : null,
      user?.id,
      serverPendingEmail,
      emailState.emailChangeSentAt,
    )
  const pendingEmail = localDismissed ? null : (serverPendingEmail ?? returnedPendingEmail)
  const confirmed =
    confirmedState.forEmail === pendingEmail
      ? { current: confirmedState.current, next: confirmedState.next }
      : { current: false, next: false }

  const emailValidation = validateNewEmail(newEmail, currentEmailForAuth)
  const canRequest =
    !requestBusy &&
    !verifyingStep &&
    meState.status === 'ready' &&
    emailValidation.valid

  async function handleRequestSubmit(event) {
    event.preventDefault()
    if (requestInFlight.current || verifyingStep) return

    if (!emailValidation.valid) {
      setRequestError(emailValidation.error)
      return
    }

    requestInFlight.current = true
    setRequestBusy(true)
    setRequestError(null)
    setRequestNotice('')
    setVerifySuccess('')
    setVerifyNotice('')
    setRefreshWarning(false)
    setStepErrors({ current: null, next: null })

    const outcome = await runEmailChangeRequest({
      newEmail,
      currentEmail: currentEmailForAuth,
      requestEmailChange,
    })

    if (!outcome.ok) {
      setRequestError(outcome.validationError ?? emailChangeErrorMessage(outcome.error))
    } else {
      // If the user previously dismissed a pending request for the same email, clear that dismissal
      // only when a new request is explicitly made.
      if (outcome.returnedPendingEmail) {
        clearDismissedEmailChange(
          typeof window !== 'undefined' ? window.localStorage : null,
          user?.id,
          outcome.returnedPendingEmail,
          user?.email_change_sent_at ?? null,
        )
      }
      setReturnedPendingEmail(outcome.returnedPendingEmail)
      setConfirmedState({ forEmail: outcome.returnedPendingEmail, current: false, next: false })
      setCurrentOtp('')
      setNewOtp('')
      setNewEmail('')
      setRequestNotice(
        outcome.returnedPendingEmail
          ? 'Verification requested. Check both your current email and your new email for confirmation codes. Your login email will not change until both are confirmed.'
          : 'Verification requested. Check your inbox for confirmation instructions. Your login email will not change until verification is complete.',
      )
    }

    requestInFlight.current = false
    setRequestBusy(false)
  }
  async function sendWelcomeEmail() {
  if (welcomeEmailBusy) return

  setWelcomeEmailBusy(true)
  setWelcomeEmailWarning(false)

  try {
    await api.post('/api/account/email-change-welcome')
  } catch {
    setWelcomeEmailWarning(true)
  } finally {
    setWelcomeEmailBusy(false)
  }
}

  function handleDismissPendingChange() {
    if (cancelBusy || requestBusy || Boolean(verifyingStep)) return
    const targetEmail = serverPendingEmail ?? returnedPendingEmail
    if (!targetEmail) return
    setCancelBusy(true)
    try {
      // Local-only dismissal: hides this pending request in this browser.
      // It does NOT cancel a pending Supabase email-change request server-side.
      if (serverPendingEmail) {
        dismissEmailChange(
          typeof window !== 'undefined' ? window.localStorage : null,
          user?.id,
          serverPendingEmail,
          emailState.emailChangeSentAt,
        )
      }
      setReturnedPendingEmail(null)
      setCurrentOtp('')
      setNewOtp('')
      setStepErrors({ current: null, next: null })
      setConfirmedState({ forEmail: null, current: false, next: false })
      setVerifyNotice('')
      setRequestError(null)
      setRequestNotice('Pending email-change request hidden on this device. It was not cancelled on the server; if you still have the verification emails, they may remain valid until they expire.')
    } finally {
      setCancelBusy(false)
    }
  }
  async function handleVerify(step, targetEmail, token) {
    if (verifyInFlight.current || requestBusy || !targetEmail) return

    verifyInFlight.current = true
    setVerifyingStep(step)
    setStepErrors((prev) => ({ ...prev, [step === 'current' ? 'current' : 'next']: null }))
    setVerifySuccess('')
    setVerifyNotice('')
    setRefreshWarning(false)

    let meRefreshFailed = false
    const outcome = await runEmailChangeVerification({
      email: targetEmail,
      token,
      verifyEmailChangeOtp,
      refreshSession,
      refreshMe: async () => {
        const res = await meState.refresh()
        if (!res?.ok) meRefreshFailed = true
      },
    })

    if (outcome.status === 'validation_error') {
      setStepErrors((prev) => ({
        ...prev,
        [step === 'current' ? 'current' : 'next']: outcome.validationError,
      }))
    } else if (outcome.status === 'error') {
      setStepErrors((prev) => ({
        ...prev,
        [step === 'current' ? 'current' : 'next']: emailChangeErrorMessage(outcome.error),
      }))
    } else if (outcome.status === 'partial') {
      const nextConfirmed = {
        forEmail: pendingEmail,
        current: step === 'current' ? true : confirmed.current,
        next: step === 'new' ? true : confirmed.next,
      }
      setConfirmedState(nextConfirmed)
      if (step === 'current') setCurrentOtp('')
      else setNewOtp('')
      setVerifyNotice(
        step === 'current'
          ? 'Current email confirmed. Now enter the verification code sent to your new email to finish changing your address.'
          : 'New email confirmed. Now enter the verification code sent to your current email to finish changing your address.',
      )
    } else if (outcome.status === 'completed') {
      setReturnedPendingEmail(null)
      setConfirmedState({ forEmail: null, current: false, next: false })
      setCurrentOtp('')
      setNewOtp('')
      setRequestNotice('')
      setVerifyNotice('')
      setStepErrors({ current: null, next: null })
      setVerifySuccess('Your email address has been updated and verified.')
      setRefreshWarning(meRefreshFailed)
      void sendWelcomeEmail()
    }

    verifyInFlight.current = false
    setVerifyingStep(null)
  }

  return (
    <section
      aria-labelledby="email-change-heading"
      aria-busy={requestBusy || Boolean(verifyingStep)}
      className="rounded-2xl border border-line bg-surface p-6 sm:p-8"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="email-change-heading" className="text-xl">
            Email address
          </h2>
          <p className="mt-2 max-w-prose text-sm text-ink-soft">
            Change your sign-in email. For your security, both your current email and your new email
            must be confirmed before the change takes effect.
          </p>
        </div>
        {identityMatched && (
          <StatusBadge tone={emailState.isVerified ? 'verified' : 'pending'}>
            {emailState.isVerified ? 'Verified' : 'Unverified'}
          </StatusBadge>
        )}
      </div>

      <dl className="mt-5 border-y border-line py-4">
        <div className="grid gap-1 sm:grid-cols-[9rem_1fr] sm:gap-4">
          <dt className="text-sm font-medium text-ink-soft">Current email</dt>
          <dd className="min-w-0 break-all text-ink">{activeDisplayEmail}</dd>
        </div>
        {pendingEmail && (
          <div className="mt-4 grid gap-1 border-t border-line pt-4 sm:grid-cols-[9rem_1fr] sm:gap-4">
            <dt className="text-sm font-medium text-ink-soft">Pending email</dt>
            <dd className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="break-all text-ink">{pendingEmail}</span>
              <StatusBadge tone="pending">Unverified · Pending</StatusBadge>
            </dd>
          </div>
        )}
      </dl>

      <form onSubmit={handleRequestSubmit} className="mt-5 space-y-4">
        <Field
          label="New email address"
          name="new-email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={newEmail}
          disabled={requestBusy || Boolean(verifyingStep) || meState.status !== 'ready'}
          aria-invalid={Boolean(requestError)}
          onChange={(event) => {
            setNewEmail(event.target.value)
            setRequestError(null)
          }}
        />

        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" disabled={!canRequest} className="!bg-maroon">
            {requestBusy ? 'Sending codes…' : 'Request email change'}
          </Button>
          {requestBusy && (
            <span role="status" className="text-sm text-ink-soft">
              Sending verification emails…
            </span>
          )}
        </div>
      </form>

      <div aria-live="polite" className="mt-4 space-y-3">
        {requestError && <Alert>{requestError}</Alert>}
        {requestNotice && <Alert tone="success">{requestNotice}</Alert>}
        {verifyNotice && <Alert tone="success">{verifyNotice}</Alert>}
        {verifySuccess && <Alert tone="success">{verifySuccess}</Alert>}
        {welcomeEmailWarning && (
  <div className="flex flex-wrap items-center justify-between gap-3 border border-line bg-surface-raised px-4 py-3 text-sm text-ink-soft">
    <span>
      Your email changed successfully, but the welcome email could not be sent.
    </span>
    <Button
      variant="secondary"
      onClick={sendWelcomeEmail}
      disabled={welcomeEmailBusy}
    >
      {welcomeEmailBusy ? 'Sending…' : 'Retry welcome email'}
    </Button>
  </div>
)}
        {refreshWarning && (
          <div className="flex flex-wrap items-center justify-between gap-3 border border-line bg-surface-raised px-4 py-3 text-sm text-ink-soft">
            <span>
              Your new email is verified, but we couldn&apos;t refresh your account display yet.
            </span>
            <Button variant="secondary" onClick={meState.retry}>
              Refresh account
            </Button>
          </div>
        )}
      </div>

      {pendingEmail && currentEmailForAuth && (
        <div className="mt-6 border border-maroon/70 bg-maroon/15 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-ink">Confirm your pending email change</h3>
                <StatusBadge tone="pending">Action required</StatusBadge>
              </div>
              <p className="mt-2 text-sm text-ink-soft">
                Enter the 6-digit code sent to each email address below. Your active email stays{' '}
                <span className="break-all text-ink">{activeDisplayEmail}</span> until both steps are
                confirmed. If you already confirmed one inbox, enter the remaining code to finish.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              onClick={handleDismissPendingChange}
              disabled={cancelBusy || requestBusy || Boolean(verifyingStep)}
              aria-label="Cancel email change"
            >
              {cancelBusy ? 'Cancelling…' : 'Cancel email change'}
            </Button>
          </div>
          <p className="mt-3 text-xs text-ink-soft">
            Cancelling hides this pending request on this device. It does not cancel a pending Supabase email-change request.
          </p>

          <div className="mt-5 space-y-4">
            <OtpStepForm
              label="Step 1 · Current email code"
              email={currentEmailForAuth}
              value={currentOtp}
              onChange={(val) => {
                setCurrentOtp(val)
                setStepErrors((prev) => ({ ...prev, current: null }))
              }}
              onSubmit={(event) => {
                event.preventDefault()
                handleVerify('current', currentEmailForAuth, currentOtp)
              }}
              busy={verifyingStep === 'current'}
              confirmed={confirmed.current}
              error={stepErrors.current}
              disabled={requestBusy || (Boolean(verifyingStep) && verifyingStep !== 'current')}
            />

            <OtpStepForm
              label="Step 2 · New email code"
              email={pendingEmail}
              value={newOtp}
              onChange={(val) => {
                setNewOtp(val)
                setStepErrors((prev) => ({ ...prev, next: null }))
              }}
              onSubmit={(event) => {
                event.preventDefault()
                handleVerify('new', pendingEmail, newOtp)
              }}
              busy={verifyingStep === 'new'}
              confirmed={confirmed.next}
              error={stepErrors.next}
              disabled={requestBusy || (Boolean(verifyingStep) && verifyingStep !== 'new')}
            />
          </div>

          <p className="mt-4 text-xs text-ink-soft">
            If your emails contain confirmation links instead of codes, you can click the link in
            each email to finish verifying.
          </p>
        </div>
      )}
    </section>
  )
}
