import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { SESSION_EXPIRED_MESSAGE } from '../../lib/apiErrors'
import Alert from '../Alert'
import Button from '../Button'

export default function SessionExpiredNotice() {
  const { signOut } = useAuth()
  const navigate = useNavigate()

  async function handleLoginAgain() {
    await signOut()
    navigate('/login')
  }

  return (
    <div>
      <Alert>{SESSION_EXPIRED_MESSAGE}</Alert>
      <Button className="mt-3" onClick={handleLoginAgain}>
        Log in again
      </Button>
    </div>
  )
}
