import { Navigate } from 'react-router-dom'
import Alert from '../components/Alert'
import AuthCard from '../components/AuthCard'
import Button from '../components/Button'
import PageLoader from '../components/PageLoader'
import { useAuth } from '../hooks/useAuth'
import { initialAuthError } from '../lib/supabaseClient'

// Where the confirmation link in the signup email lands. Supabase reads the link on startup;
// this page just shows the result.
export default function AuthCallback() {
  const { session, loading } = useAuth()

  if (initialAuthError) {
    const expired = initialAuthError.code === 'otp_expired'
    return (
      <AuthCard title="We couldn't confirm your email">
        <Alert>{expired ? 'This link has expired or was already used.' : 'This link is not valid.'}</Alert>
        <p className="mt-4 text-ink-soft">
          If you already confirmed your email, log in. If not, log in and we'll offer to send a new
          link.
        </p>
        <Button to="/login" size="lg" className="mt-6 w-full">
          Go to log in
        </Button>
      </AuthCard>
    )
  }

  if (loading) return <PageLoader label="Confirming your email" />
  return <Navigate to={session ? '/dashboard' : '/login'} replace />
}
