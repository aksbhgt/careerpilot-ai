import { Route, Routes } from 'react-router-dom'
import Button from './components/Button'
import Container from './components/Container'
import GuestRoute from './components/GuestRoute'
import Layout from './components/Layout'
import ProtectedRoute from './components/ProtectedRoute'
import AuthCallback from './pages/AuthCallback'
import Dashboard from './pages/Dashboard'
import Landing from './pages/Landing'
import Login from './pages/Login'
import Signup from './pages/Signup'

function NotFound() {
  return (
    <Container size="narrow" className="py-16 sm:py-24">
      <h1 className="text-3xl sm:text-4xl">Page not found</h1>
      <p className="mt-3 text-ink-soft">The page you opened doesn't exist or has moved.</p>
      <Button to="/" variant="secondary" className="mt-6">
        Back to home
      </Button>
    </Container>
  )
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Landing />} />

        <Route element={<GuestRoute />}>
          <Route path="login" element={<Login />} />
          <Route path="signup" element={<Signup />} />
        </Route>

        <Route path="auth/callback" element={<AuthCallback />} />

        <Route element={<ProtectedRoute />}>
          <Route path="dashboard" element={<Dashboard />} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
