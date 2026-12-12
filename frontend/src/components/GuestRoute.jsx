import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import PageLoader from './PageLoader'

// Wrap login and signup. Someone who is already logged in goes on to the dashboard.
export default function GuestRoute() {
  const { session, loading } = useAuth()
  const location = useLocation()

  if (loading) return <PageLoader />
  if (session) return <Navigate to={location.state?.from?.pathname ?? '/dashboard'} replace />
  return <Outlet />
}
