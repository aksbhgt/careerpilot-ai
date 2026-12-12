import Container from '../components/Container'
import { useAuth } from '../hooks/useAuth'

export default function Dashboard() {
  const { user } = useAuth()
  const name = user?.user_metadata?.full_name

  return (
    <Container className="py-16 sm:py-24">
      <h1 className="text-3xl sm:text-4xl">{name ? `Welcome, ${name}` : 'Welcome'}</h1>
      <p className="mt-3 max-w-prose text-lg text-ink-soft">
        You're logged in as {user?.email}. Your dashboard arrives in the next step.
      </p>
    </Container>
  )
}
