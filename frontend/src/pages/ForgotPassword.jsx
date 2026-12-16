import { useState } from 'react'
import Alert from '../components/Alert'
import AuthCard from '../components/AuthCard'
import Button from '../components/Button'
import Field from '../components/Field'
import TextLink from '../components/TextLink'
import { useAuth } from '../hooks/useAuth'
import { authErrorMessage } from '../lib/authErrors'

export default function ForgotPassword() {
  const { requestPasswordReset } = useAuth()
  const [email, setEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [sentTo, setSentTo] = useState('')

  async function handleSubmit(event) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      const { error: resetError } = await requestPasswordReset(email.trim())
      if (resetError) {
        setError(authErrorMessage(resetError))
        return
      }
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
            Remembered it? <TextLink to="/login">Log in</TextLink>
          </>
        }
      >
        {/* Same message whether or not the address has an account, so nobody can use this form to find out. */}
        <p>
          If an account exists for <strong className="font-semibold">{sentTo}</strong>, we sent a link
          to reset the password.
        </p>
        <p className="mt-3 text-sm text-ink-soft">
          It can take a few minutes. Check your spam folder too. Each link works once, so open the
          newest email.
        </p>
        <Button variant="secondary" className="mt-6 w-full" onClick={() => setSentTo('')}>
          Use a different email
        </Button>
      </AuthCard>
    )
  }

  return (
    <AuthCard
      title="Reset your password"
      subtitle="Enter your email and we'll send you a link to choose a new password."
      footer={
        <>
          Remembered it? <TextLink to="/login">Log in</TextLink>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && <Alert>{error}</Alert>}
        <Field
          label="Email"
          type="email"
          name="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <Button type="submit" size="lg" className="w-full" disabled={submitting}>
          {submitting ? 'Sending link…' : 'Send reset link'}
        </Button>
      </form>
    </AuthCard>
  )
}
