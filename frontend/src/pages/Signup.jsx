import { useState } from 'react'
import Alert from '../components/Alert'
import AuthCard from '../components/AuthCard'
import Button from '../components/Button'
import Field from '../components/Field'
import TextLink from '../components/TextLink'
import { useAuth } from '../hooks/useAuth'
import { authErrorMessage } from '../lib/authErrors'

export default function Signup() {
  const { signUp } = useAuth()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [sentTo, setSentTo] = useState('')

  async function handleSubmit(event) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      const { error: signUpError } = await signUp({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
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
        <Button type="submit" size="lg" className="w-full" disabled={submitting}>
          {submitting ? 'Creating account…' : 'Create account'}
        </Button>
        <p className="text-sm text-ink-soft">
          We use your resume only to give you results.{' '}
          <a
            href="/#privacy"
            className="rounded-sm underline underline-offset-4 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            How we handle your data
          </a>
        </p>
      </form>
    </AuthCard>
  )
}
