import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Alert from '../components/Alert'
import AuthCard from '../components/AuthCard'
import Button from '../components/Button'
import Field from '../components/Field'
import TextLink from '../components/TextLink'
import { useAuth } from '../hooks/useAuth'
import { authErrorMessage } from '../lib/authErrors'
import { hasRequiredSignupConsent, LEGAL_PATHS } from '../lib/legalConsent'
import {
  DUPLICATE_SIGNUP_MESSAGE,
  classifySignupResult,
  normalizeSignupOtp,
  secondsRemaining,
  SIGNUP_OTP_LENGTH,
  SIGNUP_RESEND_COOLDOWN_SECONDS,
  signupOtpErrorMessage,
  validateSignupOtp,
} from '../lib/signupOtp'

export default function Signup() {
  const { signUp, verifySignupOtp, resendSignupOtp } = useAuth()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [ageConfirmed, setAgeConfirmed] = useState(false)
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [privacyAcknowledged, setPrivacyAcknowledged] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  // OTP verification state is in-memory only (never persisted).
  const [pendingEmail, setPendingEmail] = useState('')
  const [otp, setOtp] = useState('')
  const [otpError, setOtpError] = useState('')
  const [otpNotice, setOtpNotice] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [resending, setResending] = useState(false)
  const [resendAvailableAt, setResendAvailableAt] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const consent = { ageConfirmed, termsAccepted, privacyAcknowledged }
  const canSubmit = hasRequiredSignupConsent(consent)

  const resendSeconds = secondsRemaining(resendAvailableAt, now)
  const canResend = !resending && resendSeconds === 0

  useEffect(() => {
    if (!pendingEmail || resendAvailableAt <= now) return undefined
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [pendingEmail, resendAvailableAt, now])

  function startResendCooldown() {
    const next = Date.now() + SIGNUP_RESEND_COOLDOWN_SECONDS * 1000
    setNow(Date.now())
    setResendAvailableAt(next)
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!hasRequiredSignupConsent(consent)) {
      setError('Confirm that you are at least 18 and accept the Terms and Privacy Policy.')
      return
    }

    setSubmitting(true)
    setError('')
    try {
      const normalizedEmail = email.trim()
      const result = await signUp({
        fullName: fullName.trim(),
        email: normalizedEmail,
        password,
        consent,
      })
      if (result?.error) {
        setError(authErrorMessage(result.error))
        return
      }

      const outcome = classifySignupResult(result)
      if (outcome.status === 'existing_user_obfuscated') {
        // Supabase may obfuscate existing confirmed users as a successful signup with
        // an explicitly empty identities array. Do not show success or move to OTP.
        setError(DUPLICATE_SIGNUP_MESSAGE)
        setPendingEmail('')
        setOtp('')
        setOtpError('')
        setOtpNotice('')
        setResendAvailableAt(0)
        return
      }

      // With email confirmation enabled there is no session yet; collect the OTP from the email.
      // If confirmation is disabled, AuthProvider receives a session and the guest route redirects.
      setPendingEmail(normalizedEmail)
      setOtp('')
      setOtpError('')
      setOtpNotice('We sent a 6-digit code to your email. Enter it below to confirm your account.')
      startResendCooldown()
    } catch (err) {
      setError(authErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleVerifyOtp(event) {
    event.preventDefault()
    const validation = validateSignupOtp(otp)
    if (!validation.valid) {
      setOtpError(validation.error)
      return
    }

    setVerifying(true)
    setOtpError('')
    setOtpNotice('')
    try {
      const { data, error: verifyError } = await verifySignupOtp({
        email: pendingEmail,
        token: validation.token,
      })
      if (verifyError) {
        setOtpError(signupOtpErrorMessage(verifyError))
        return
      }
      // Successful verification returns a session; AuthProvider's onAuthStateChange picks it up
      // and the guest route redirects to the dashboard. If no session is returned, give a clear next step.
      if (!data?.session) {
        setOtpNotice('Email confirmed. You can now log in to continue.')
      }
    } catch (err) {
      setOtpError(signupOtpErrorMessage(err))
    } finally {
      setVerifying(false)
    }
  }

  async function handleResend() {
    if (!canResend || !pendingEmail) return
    setResending(true)
    setOtpError('')
    setOtpNotice('')
    try {
      const { error: resendError } = await resendSignupOtp(pendingEmail)
      if (resendError) {
        setOtpError(signupOtpErrorMessage(resendError))
        // On rate limits, keep/extend the cooldown so the UI stays honest.
        if (resendError.code === 'over_email_send_rate_limit' || resendError.status === 429) {
          startResendCooldown()
        }
        return
      }
      startResendCooldown()
      setOtpNotice('We sent a new code. Check your inbox and spam folder.')
    } catch (err) {
      setOtpError(signupOtpErrorMessage(err))
    } finally {
      setResending(false)
    }
  }

  function handleBackToSignup() {
    // Local UI reset only; no account is created again.
    setPendingEmail('')
    setOtp('')
    setOtpError('')
    setOtpNotice('')
    setResendAvailableAt(0)
    setError('')
  }

  if (pendingEmail) {
    const otpValidation = validateSignupOtp(otp)
    return (
      <AuthCard
        title="Verify your email"
        subtitle="Enter the 6-digit code we emailed you."
        footer={
          <>
            Wrong email?{' '}
            <button
              type="button"
              onClick={handleBackToSignup}
              className="rounded-sm text-rose underline underline-offset-4 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose"
            >
              Go back to sign up
            </button>
            {' · '}
            <TextLink to="/login">Log in</TextLink>
          </>
        }
      >
        <form onSubmit={handleVerifyOtp} className="space-y-5">
          {otpError && <Alert>{otpError}</Alert>}
          {otpNotice && <Alert tone="success">{otpNotice}</Alert>}
          <p className="text-sm text-ink-soft">
            We sent a code to <strong className="font-semibold text-ink">{pendingEmail}</strong>. It can take a
            minute. Check your spam folder too.
          </p>
          <Field
            label="Verification code"
            name="otp"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            maxLength={SIGNUP_OTP_LENGTH}
            placeholder="123456"
            value={otp}
            aria-invalid={Boolean(otpError)}
            hint="6 digits, numbers only."
            onChange={(event) => {
              setOtp(normalizeSignupOtp(event.target.value))
              if (otpError) setOtpError('')
            }}
          />
          <Button type="submit" size="lg" className="w-full" disabled={verifying || !otpValidation.valid}>
            {verifying ? 'Verifying…' : 'Verify email'}
          </Button>
          <div className="space-y-2">
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={handleResend}
              disabled={!canResend}
            >
              {resending
                ? 'Sending…'
                : resendSeconds > 0
                  ? `Resend code in ${resendSeconds}s`
                  : 'Resend code'}
            </Button>
            <p className="text-center text-sm text-ink-soft">
              Didn&apos;t get it? You can request a new code when the timer ends.
            </p>
          </div>
        </form>
      </AuthCard>
    )
  }

  return (
    <AuthCard
      title="Create your account"
      subtitle="Free while we're in early access."
      footer={
        <>
          Already have an account? <TextLink to="/login">Log in</TextLink>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
        <Alert>
          <p>{error}</p>
          {error === DUPLICATE_SIGNUP_MESSAGE && (
            <p className="mt-2">
              <Link to="/login" className="font-medium text-rose underline decoration-rose/40 underline-offset-4 hover:decoration-rose">
                Log in
              </Link>
              <span className="text-ink-soft"> or </span>
              <Link to="/forgot-password" className="font-medium text-rose underline decoration-rose/40 underline-offset-4 hover:decoration-rose">
                reset your password
              </Link>
            </p>
          )}
        </Alert>
      )}
        <Field
          label="Full name"
          name="name"
          autoComplete="name"
          required
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
        />
        <Field
          label="Email"
          type="email"
          name="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <Field
          label="Password"
          type="password"
          name="password"
          autoComplete="new-password"
          required
          minLength={8}
          hint="At least 8 characters."
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <fieldset className="space-y-4">
          <legend className="text-sm font-medium">Required confirmations</legend>
          <div className="flex items-start gap-3">
            <input
              id="age-confirmation"
              type="checkbox"
              required
              checked={ageConfirmed}
              onChange={(event) => setAgeConfirmed(event.target.checked)}
              className="mt-1 size-4 rounded border-line accent-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose"
            />
            <label htmlFor="age-confirmation" className="text-sm leading-6">
              I confirm that I am at least 18 years old.
            </label>
          </div>
          <div className="flex items-start gap-3">
            <input
              id="terms-acceptance"
              type="checkbox"
              required
              checked={termsAccepted}
              onChange={(event) => setTermsAccepted(event.target.checked)}
              className="mt-1 size-4 rounded border-line accent-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose"
            />
            <div className="text-sm leading-6">
              <label htmlFor="terms-acceptance">I agree to the Terms of Service.</label>{' '}
              <Link
                to={LEGAL_PATHS.terms}
                className="rounded-sm text-rose underline underline-offset-4 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose"
              >
                Read the Terms
              </Link>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <input
              id="privacy-acknowledgement"
              type="checkbox"
              required
              checked={privacyAcknowledged}
              onChange={(event) => setPrivacyAcknowledged(event.target.checked)}
              className="mt-1 size-4 rounded border-line accent-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose"
            />
            <div className="text-sm leading-6">
              <label htmlFor="privacy-acknowledgement">I acknowledge the Privacy Policy.</label>{' '}
              <Link
                to={LEGAL_PATHS.privacy}
                className="rounded-sm text-rose underline underline-offset-4 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose"
              >
                Read the Privacy Policy
              </Link>
            </div>
          </div>
        </fieldset>
        <Button type="submit" size="lg" className="w-full" disabled={submitting || !canSubmit}>
          {submitting ? 'Creating account…' : 'Create account'}
        </Button>
        <p className="text-sm text-ink-soft">
          Your age confirmation is a self-declaration. We do not ask for your date of birth or identity documents.
        </p>
      </form>
    </AuthCard>
  )
}
