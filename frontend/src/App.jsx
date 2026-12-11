import { Route, Routes } from 'react-router-dom'
import Button from './components/Button'
import Container from './components/Container'
import Layout from './components/Layout'

// Temporary pages. The real landing page replaces Home in Step 3.
function Home() {
  return (
    <Container className="py-16 sm:py-24">
      <h1 className="max-w-2xl text-4xl sm:text-5xl">Design base is ready</h1>
      <p className="mt-4 max-w-prose text-lg text-ink-soft">
        Colors, type, buttons, navbar and footer are in place. This placeholder page gets replaced by
        the landing page in the next step.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Button size="lg">Primary</Button>
        <Button size="lg" variant="secondary">
          Secondary
        </Button>
        <Button size="lg" variant="ghost">
          Ghost
        </Button>
        <Button size="lg" disabled>
          Disabled
        </Button>
      </div>
    </Container>
  )
}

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
        <Route index element={<Home />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
