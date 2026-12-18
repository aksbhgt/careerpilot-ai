import { useState } from 'react'
import { Link } from 'react-router-dom'
import Alert from '../components/Alert'
import AuthCard from '../components/AuthCard'
import Button from '../components/Button'
import Field from '../components/Field'
import TextLink from '../components/TextLink'
import { useAuth } from '../hooks/useAuth'
import { authErrorMessage } from '../lib/authErrors'
import { hasRequiredSignupConsent, LEGAL_PATHS } from '../lib/legalConsent'

export default function Signup() {
  const { signUp } = useAuth()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [ageConfirmed, setAgeConfirmed] = useState(false)
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [privacyAcknowledged, setPrivacyAcknowledged] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [sentTo, setSentTo] = useState('')
  const consent = { ageConfirmed, termsAccepted, privacyAcknowledged }
  const canSubmit = hasRequiredSignupConsent(consent)

  async function handleSubmit(event) {
    event.preventDefault()
    if (!hasRequiredSignupConsent(consent)) {
      setError('Confirm that you are at least 18 and accept the Terms and Privacy Policy.')
      return
    }

    setSubmitting(true)
    setError('')
    try {
      const { error: signUpError } = await signUp({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        consent,
      })
      if (signUpError) {
        setError(authErrorMessage(signUpError))
        return
      }
      // With email confirmation on there is no session yet, so ask them to check their inbox.
      // With it off, the session arrives and the guest route moves them to the dashboard.
      setSentTo(email.trim())
    } catch (err) {
      setError(authErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  if (sentTo) {
    return (
      <AuthCard
        title="Check your email"
        footer={
          <>
            Already confirmed? <TextLink to="/login">Log in</TextLink>
          </>
        }
      >
        <p>
          We sent a confirmation link to <strong className="font-semibold">{sentTo}</strong>. Open it
          to finish creating your account.
        </p>
        <p className="mt-3 text-sm text-ink-soft">
          It can take a few minutes. Check your spam folder too. If you already have an account with
          this email, just log in.
        </p>
        <Button variant="secondary" className="mt-6 w-full" onClick={() => setSentTo('')}>
          Use a different email
        </Button>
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
        {error && <Alert>{error}</Alert>}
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
              className="mt-1 size-4 rounded border-line accent-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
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
              className="mt-1 size-4 rounded border-line accent-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            />
            <div className="text-sm leading-6">
              <label htmlFor="terms-acceptance">I agree to the Terms of Service.</label>{' '}
              <Link
                to={LEGAL_PATHS.terms}
                className="rounded-sm text-brand-strong underline underline-offset-4 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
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
              className="mt-1 size-4 rounded border-line accent-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            />
            <div className="text-sm leading-6">
              <label htmlFor="privacy-acknowledgement">
                I acknowledge the Privacy Policy.
              </label>{' '}
              <Link
                to={LEGAL_PATHS.privacy}
                className="rounded-sm text-brand-strong underline underline-offset-4 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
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
          Your age confirmation is a self-declaration. We do not ask for your date of birth or
          identity documents.
        </p>
      </form>
    </AuthCard>
  )
}
