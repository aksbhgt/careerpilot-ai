import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import Button from './components/Button'
import Container from './components/Container'
import NotFoundArt from './components/fx/NotFoundArt'
import SplitWords from './components/fx/SplitWords'
import GuestRoute from './components/GuestRoute'
import Layout from './components/Layout'
import PageLoader from './components/PageLoader'
import ProtectedRoute from './components/ProtectedRoute'
import ChristmasExperience from './components/ChristmasExperience'
import SnowCaps from './components/SnowCaps'
import Landing from './pages/Landing'
import { LEGAL_PATHS } from './lib/legalConsent'

function lazyPage(loader) {
  const Component = lazy(loader)
  return function LazyPage() {
    return (
      <Suspense fallback={<PageLoader />}>
        <Component />
      </Suspense>
    )
  }
}

const DashboardLayout = lazyPage(() => import('./components/dashboard/DashboardLayout'))
const AuthCallback = lazyPage(() => import('./pages/AuthCallback'))
const Login = lazyPage(() => import('./pages/Login'))
const Signup = lazyPage(() => import('./pages/Signup'))
const ForgotPassword = lazyPage(() => import('./pages/ForgotPassword'))
const ResetPassword = lazyPage(() => import('./pages/ResetPassword'))
const PrivacyPolicy = lazyPage(() => import('./pages/PrivacyPolicy'))
const TermsOfService = lazyPage(() => import('./pages/TermsOfService'))
const Account = lazyPage(() => import('./pages/dashboard/Account'))
const Interview = lazyPage(() => import('./pages/dashboard/Interview'))
const Overview = lazyPage(() => import('./pages/dashboard/Overview'))
const Resume = lazyPage(() => import('./pages/dashboard/Resume'))

function NotFound() {
  return (
    <section className="relative overflow-hidden">
      <NotFoundArt />
      <Container size="narrow" className="relative py-20 sm:py-32">
        <SplitWords as="h1" text="Page not found" className="text-5xl sm:text-7xl" />
        <p className="mt-4 max-w-prose text-lg text-ink-soft">The page you opened doesn't exist or has moved.</p>
        <Button to="/" className="mt-8">
          Back to home
        </Button>
      </Container>
    </section>
  )
}

export default function App() {
  return (
    <>
      <ChristmasExperience />
      <SnowCaps />
      <Routes>
      {/* Logged-in area: its own layout, without the marketing navbar and footer. */}
      <Route element={<ProtectedRoute />}>
        <Route element={<DashboardLayout />}>
          <Route path="dashboard" element={<Overview />} />
          <Route path="dashboard/resume" element={<Resume />} />
          <Route path="dashboard/interview" element={<Interview />} />
          <Route path="dashboard/account" element={<Account />} />
        </Route>
      </Route>

      <Route element={<Layout />}>
        <Route index element={<Landing />} />
        <Route path={LEGAL_PATHS.privacy} element={<PrivacyPolicy />} />
        <Route path={LEGAL_PATHS.terms} element={<TermsOfService />} />

        <Route element={<GuestRoute />}>
          <Route path="login" element={<Login />} />
          <Route path="signup" element={<Signup />} />
          <Route path="forgot-password" element={<ForgotPassword />} />
        </Route>

        <Route path="auth/callback" element={<AuthCallback />} />
        {/* Not a guest route: the reset link logs the person in before they set a password. */}
<Route path="auth/reset-password" element={<ResetPassword />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
    </>
  )
}
