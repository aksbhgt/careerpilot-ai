import { useRef, useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import Alert from '../../components/Alert'
import Button from '../../components/Button'
import AccountPanel from '../../components/dashboard/AccountPanel'
import ConfirmDialog from '../../components/dashboard/ConfirmDialog'
import EmailChangeSection from '../../components/dashboard/EmailChangeSection'
import ProfileEditor from '../../components/dashboard/ProfileEditor'
import SessionExpiredNotice from '../../components/dashboard/SessionExpiredNotice'
import Field from '../../components/Field'
import { useAuth } from '../../hooks/useAuth'
import { api, errorMessage } from '../../lib/api'
import { isConnectionError, isSessionError } from '../../lib/apiErrors'

const CONFIRM_WORD = 'DELETE'

export default function Account() {
  const { meState } = useOutletContext()
  const { signOut } = useAuth()
  const navigate = useNavigate()
  const inFlight = useRef(false)
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  function openDialog() {
    setTyped('')
    setError(null)
    setOpen(true)
  }

  function closeDialog() {
    if (!busy) setOpen(false)
  }

  async function confirmDelete() {
    if (inFlight.current || typed.trim().toUpperCase() !== CONFIRM_WORD) return
    inFlight.current = true
    setBusy(true)
    setError(null)
    try {
      await api.delete('/api/account')
    } catch (failure) {
      // Nothing was confirmed as deleted, so stay logged in and say what happened.
      setError(failure)
      inFlight.current = false
      setBusy(false)
      return
    }
    // The account is gone on the server. Clear the browser session. With scope "local" supabase-js
    // removes it here first, then asks the server to revoke it. That request fails for a deleted
    // user, and supabase-js treats that failure as "already signed out".
    try {
      await signOut({ scope: 'local' })
    } catch {
      // Navigating away below still ends the visit.
    }
    navigate('/login', { replace: true, state: { notice: 'Your account and all its data were deleted.' } })
  }

  let failure = null
  if (error) {
    if (isSessionError(error)) failure = <SessionExpiredNotice />
    else if (isConnectionError(error)) {
      failure = (
        <Alert>
          We couldn't confirm that your account was deleted. Check your connection and try again. If you are logged
          out, the deletion went through.
        </Alert>
      )
    } else failure = <Alert>{errorMessage(error)}</Alert>
  }

  return (
    <>
      <h1 className="text-3xl sm:text-4xl">Account</h1>
      <p className="mt-3 max-w-prose text-lg text-ink-soft">Your login details and your data.</p>

      <div className="mt-8 space-y-6">
        <AccountPanel state={meState} onRetry={meState.retry} />
        <EmailChangeSection meState={meState} />
        <ProfileEditor />

        <section aria-labelledby="data-heading" className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
          <h2 id="data-heading" className="text-xl">
            What we store
          </h2>
          <p className="mt-3 text-ink-soft">
            Your login details, and the text we read from the resumes you upload. We don't keep the original files. You
            can delete a single resume from the Resume page.
          </p>
        </section>

        <section aria-labelledby="danger-heading" className="rounded-2xl border border-red-400/30 bg-red-500/10 p-6 sm:p-8">
          <h2 id="danger-heading" className="text-xl text-red-300">
            Danger zone
          </h2>
          <p className="mt-3 max-w-prose text-ink-soft">
            Deleting your account permanently removes your login and everything stored with it, including all your saved
            resumes. This can't be undone.
          </p>
          <Button variant="danger" className="mt-5" onClick={openDialog}>
            Delete my account
          </Button>
        </section>
      </div>

      <ConfirmDialog
        open={open}
        title="Delete your account?"
        confirmLabel="Delete everything"
        busyLabel="Deleting…"
        busy={busy}
        confirmDisabled={typed.trim().toUpperCase() !== CONFIRM_WORD}
        onConfirm={confirmDelete}
        onCancel={closeDialog}
      >
        <p>
          This permanently deletes your account, your saved resumes and all data stored with them. You won't be able
          to get them back.
        </p>
        <Field
          label={`Type ${CONFIRM_WORD} to confirm`}
          name="confirm-delete"
          autoComplete="off"
          value={typed}
          disabled={busy}
          onChange={(event) => setTyped(event.target.value)}
        />
        {failure}
      </ConfirmDialog>
    </>
  )
}
