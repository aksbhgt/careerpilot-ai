import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import Alert from '../components/Alert'
import AuthCard from '../components/AuthCard'
import Button from '../components/Button'
import Field from '../components/Field'
import TextLink from '../components/TextLink'
import { useAuth } from '../hooks/useAuth'
import { authErrorMessage } from '../lib/authErrors'
import {
  normalizeSignupOtp,
  secondsRemaining,
  SIGNUP_OTP_LENGTH,
  SIGNUP_RESEND_COOLDOWN_SECONDS,
  signupOtpErrorMessage,
  validateSignupOtp,
} from '../lib/signupOtp'

export default function Login() {
  const { signIn, resendSignupOtp, verifySignupOtp } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [resending, setResending] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [error, setError] = useState(null)
  const [otp, setOtp] = useState('')
  const [otpError, setOtpError] = useState('')
  const [resendAvailableAt, setResendAvailableAt] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const location = useLocation()
  const [notice, setNotice] = useState('')
  const [stateNoticeSeen, setStateNoticeSeen] = useState(false)
  // A notice passed through navigation (for example after account deletion). Read it on every render,
  // because this page may already be mounted by the time the navigation arrives.
  const shownNotice = notice || (stateNoticeSeen ? '' : (location.state?.notice ?? ''))

  const needsEmailConfirmation = error?.code === 'email_not_confirmed'
  const resendSeconds = secondsRemaining(resendAvailableAt, now)
  const canResend = !resending && resendSeconds === 0 && Boolean(email.trim())

  useEffect(() => {
    if (!needsEmailConfirmation || resendAvailableAt <= now) return undefined
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [needsEmailConfirmation, resendAvailableAt, now])

  function startResendCooldown() {
    const next = Date.now() + SIGNUP_RESEND_COOLDOWN_SECONDS * 1000
    setNow(Date.now())
    setResendAvailableAt(next)
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    setOtpError('')
    setNotice('')
    setStateNoticeSeen(true)
    try {
      const { error: signInError } = await signIn({ email: email.trim(), password })
      if (signInError) setError(signInError)
      // On success the guest route sends them to the dashboard.
    } catch (err) {
      setError(err)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleResend() {
    if (!canResend) return
    setResending(true)
    setNotice('')
    setOtpError('')
    try {
      const { error: resendError } = await resendSignupOtp(email.trim())
      if (resendError) {
        setOtpError(signupOtpErrorMessage(resendError))
        if (resendError.code === 'over_email_send_rate_limit' || resendError.status === 429) {
          startResendCooldown()
        }
        return
      }
      startResendCooldown()
      setNotice('We sent a new 6-digit code. Check your inbox and spam folder.')
    } catch (err) {
      setOtpError(signupOtpErrorMessage(err))
    } finally {
      setResending(false)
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
    setNotice('')
    try {
      const { data, error: verifyError } = await verifySignupOtp({
        email: email.trim(),
        token: validation.token,
      })
      if (verifyError) {
        setOtpError(signupOtpErrorMessage(verifyError))
        return
      }
      if (!data?.session) {
        setNotice('Email confirmed. Log in with your password to continue.')
      }
      // If a session was returned, AuthProvider updates and the guest route redirects.
    } catch (err) {
      setOtpError(signupOtpErrorMessage(err))
    } finally {
      setVerifying(false)
    }
  }

  const otpValidation = validateSignupOtp(otp)

  return (
    <AuthCard
      title="Log in"
      footer={
        <>
          New here? <TextLink to="/signup">Create an account</TextLink>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && <Alert>{authErrorMessage(error)}</Alert>}
        {shownNotice && <Alert tone="success">{shownNotice}</Alert>}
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
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <p className="text-sm">
          <TextLink to="/forgot-password">Forgot password?</TextLink>
        </p>
        <Button type="submit" size="lg" className="w-full" disabled={submitting}>
          {submitting ? 'Logging in…' : 'Log in'}
        </Button>
      </form>

      {needsEmailConfirmation && (
        <div className="mt-6 space-y-4 border-t border-line pt-6">
          <div>
            <p className="font-mono text-xs tracking-[0.09em] text-ink-soft uppercase">Confirm your email</p>
            <p className="mt-2 text-sm text-ink-soft">
              Enter the 6-digit code from your signup email. You can&apos;t log in until your email is confirmed.
            </p>
          </div>
          {otpError && <Alert>{otpError}</Alert>}
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <Field
              label="Verification code"
              name="login-otp"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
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
            <Button type="submit" className="w-full" disabled={verifying || !otpValidation.valid}>
              {verifying ? 'Verifying…' : 'Verify email'}
            </Button>
          </form>
          <Button variant="secondary" className="w-full" onClick={handleResend} disabled={!canResend}>
            {resending
              ? 'Sending…'
              : resendSeconds > 0
                ? `Resend code in ${resendSeconds}s`
                : 'Resend verification code'}
          </Button>
        </div>
      )}
    </AuthCard>
  )
}
