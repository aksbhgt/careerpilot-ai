import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import Alert from '../components/Alert'
import AuthCard from '../components/AuthCard'
import Button from '../components/Button'
import Field from '../components/Field'
import TextLink from '../components/TextLink'
import { useAuth } from '../hooks/useAuth'
import { authErrorMessage } from '../lib/authErrors'

export default function Login() {
  const { signIn, resendConfirmation } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [resending, setResending] = useState(false)
  const [error, setError] = useState(null)
  const location = useLocation()
  const [notice, setNotice] = useState('')
  const [stateNoticeSeen, setStateNoticeSeen] = useState(false)
  // A notice passed through navigation (for example after account deletion). Read it on every render,
  // because this page may already be mounted by the time the navigation arrives.
  const shownNotice = notice || (stateNoticeSeen ? '' : (location.state?.notice ?? ''))

  async function handleSubmit(event) {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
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
    if (resending) return
    setResending(true)
    setNotice('')
    try {
      const { error: resendError } = await resendConfirmation(email.trim())
      if (resendError) {
        setError(resendError)
        return
      }
      setError(null)
      setNotice('We sent a new link. Check your inbox and spam folder.')
    } catch (err) {
      setError(err)
    } finally {
      setResending(false)
    }
  }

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
        {error?.code === 'email_not_confirmed' && (
          <Button variant="secondary" className="w-full" onClick={handleResend} disabled={resending}>
            {resending ? 'Sending…' : 'Resend confirmation email'}
          </Button>
        )}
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
    </AuthCard>
  )
}
