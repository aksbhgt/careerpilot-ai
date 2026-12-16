import { useState } from 'react'
import Alert from '../components/Alert'
import AuthCard from '../components/AuthCard'
import Button from '../components/Button'
import Field from '../components/Field'
import PageLoader from '../components/PageLoader'
import { useAuth } from '../hooks/useAuth'
import { authErrorMessage } from '../lib/authErrors'
import { initialAuthError } from '../lib/supabaseClient'

// Where the link in the reset email lands. Supabase reads the link on startup and signs the
// person in with a short-lived recovery session, which is what allows the password change.
export default function ResetPassword() {
  const { session, loading, updatePassword } = useAuth()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    if (password !== confirm) {
      setError('The two passwords do not match.')
      return
    }
    setSubmitting(true)
    try {
      const { error: updateError } = await updatePassword(password)
      if (updateError) {
        setError(authErrorMessage(updateError))
        return
      }
      setDone(true)
    } catch (err) {
      setError(authErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  if (done) {
    return (
      <AuthCard title="Password updated">
        <Alert tone="success">Your password was changed. Other devices were logged out.</Alert>
        <Button to="/dashboard" size="lg" className="mt-6 w-full">
          Go to dashboard
        </Button>
      </AuthCard>
    )
  }

  if (!initialAuthError && loading) return <PageLoader label="Checking your reset link" />

  // Supabase puts an error in the link when it is expired or already used. With no error and no
  // session, the page was opened directly or the session is gone.
  if (initialAuthError || !session) {
    const expired = initialAuthError?.code === 'otp_expired' || !initialAuthError
    return (
      <AuthCard title="This reset link can't be used">
        <Alert>
          {expired
            ? 'The link has expired, was already used, or is missing.'
            : 'This link is not valid.'}
        </Alert>
        <p className="mt-4 text-ink-soft">Request a new link and open the newest email.</p>
        <Button to="/forgot-password" size="lg" className="mt-6 w-full">
          Send a new link
        </Button>
      </AuthCard>
    )
  }

  return (
    <AuthCard title="Choose a new password">
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && <Alert>{error}</Alert>}
        <Field
          label="New password"
          type="password"
          name="new-password"
          autoComplete="new-password"
          required
          minLength={8}
          hint="At least 8 characters."
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <Field
          label="Confirm new password"
          type="password"
          name="confirm-password"
          autoComplete="new-password"
          required
          minLength={8}
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
        />
        <Button type="submit" size="lg" className="w-full" disabled={submitting}>
          {submitting ? 'Saving…' : 'Update password'}
        </Button>
      </form>
    </AuthCard>
  )
}
