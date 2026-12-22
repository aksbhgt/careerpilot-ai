import { useRef, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import Alert from '../Alert'
import Button from '../Button'
import Working from '../fx/Working'
import SessionExpiredNotice from './SessionExpiredNotice'
import { api, errorMessage } from '../../lib/api'
import { isSessionError } from '../../lib/apiErrors'
import {
  normalizeProfile,
  PROFILE_FIELD_MAX_LENGTH,
  profileUpdatePayload,
  validateProfile,
} from '../../lib/profile'

const labelClass = 'block font-mono text-xs tracking-[0.09em] text-ink-soft uppercase'
const wrapClass =
  'relative mt-2 after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:origin-left after:scale-x-0 after:bg-rose after:transition-transform after:duration-300 focus-within:after:scale-x-100'
const inputClass =
  'h-12 w-full rounded-none border border-line bg-paper px-3.5 text-base text-ink transition-colors hover:border-bone/40 focus-visible:border-rose focus-visible:outline-none aria-[invalid=true]:border-red-400 disabled:opacity-60'

export default function ProfileEditor() {
  const { profileState, updateProfile } = useOutletContext()
  const { profile, status } = profileState
  const [draftState, setDraft] = useState(null)
  const draft = draftState ?? profile
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [success, setSuccess] = useState('')
  const [showValidation, setShowValidation] = useState(false)
  const inFlight = useRef(false)

  const errors = validateProfile(draft)
  const hasChanges = Object.keys(profile).some((field) => draft[field] !== profile[field])
  const hasValidationErrors = Object.keys(errors).length > 0

  function updateField(event) {
    const { name, value } = event.target
    setDraft((current) => ({ ...(current ?? profile), [name]: value }))
    setError(null)
    setSuccess('')
  }

  async function saveProfile(event) {
    event.preventDefault()
    setShowValidation(true)
    if (inFlight.current || !hasChanges || hasValidationErrors) return

    inFlight.current = true
    setSaving(true)
    setError(null)
    setSuccess('')
    try {
      const updated = normalizeProfile(
        await api.patch('/api/profile', profileUpdatePayload(draft)),
      )
      updateProfile(updated)
      setDraft(updated)
      setSuccess('Your profile was saved.')
      setShowValidation(false)
    } catch (failure) {
      setError(failure)
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  const fields = [
    ['profile-full-name', 'full_name', 'Full name', 'name', 'profile-name-error'],
    ['profile-interested-job-role', 'interested_job_role', 'Interested job role', 'off', 'profile-role-error'],
    ['profile-course', 'course', 'Course', 'off', 'profile-course-error'],
  ]

  return (
    <section
      aria-labelledby="profile-heading"
      aria-busy={status === 'loading' || saving}
      className="border border-line border-t-2 border-t-maroon bg-surface p-6 sm:p-8"
    >
      <h2 id="profile-heading" className="text-2xl">
        Profile
      </h2>
      <p className="mt-2 text-sm text-ink-soft">
        Update the name, course, and interested job role shown on your profile.
      </p>

      {status === 'loading' && (
        <div>
          <p role="status" className="mt-5 text-ink-soft">
            Loading your profile…
          </p>
          <div aria-hidden="true" className="mt-4 space-y-3">
            <div className="h-12 animate-pulse bg-line" />
            <div className="h-12 animate-pulse bg-line" />
          </div>
        </div>
      )}

      {status === 'error' && (
        <div className="mt-5">
          {isSessionError(profileState.error) ? (
            <SessionExpiredNotice />
          ) : (
            <>
              <Alert>{errorMessage(profileState.error)}</Alert>
              <Button variant="secondary" className="mt-4" onClick={profileState.retry}>
                Try again
              </Button>
            </>
          )}
        </div>
      )}

      {status === 'ready' && (
        <form onSubmit={saveProfile} className="auth-stagger mt-5 space-y-5">
          {fields.map(([id, name, label, autoComplete, errorId]) => (
            <div key={id}>
              <label htmlFor={id} className={labelClass}>
                {label}
              </label>
              <div className={wrapClass}>
                <input
                  id={id}
                  name={name}
                  type="text"
                  autoComplete={autoComplete}
                  maxLength={PROFILE_FIELD_MAX_LENGTH}
                  value={draft[name]}
                  disabled={saving || isSessionError(error)}
                  onChange={updateField}
                  aria-invalid={showValidation && Boolean(errors[name])}
                  aria-describedby={showValidation && errors[name] ? errorId : undefined}
                  className={inputClass}
                />
              </div>
              {showValidation && errors[name] && (
                <p id={errorId} className="mt-1.5 text-sm text-red-300">
                  {errors[name]}
                </p>
              )}
            </div>
          ))}

          <div className="flex flex-wrap items-center gap-4">
            <Button
              type="submit"
              disabled={saving || isSessionError(error) || !hasChanges}
            >
              {saving ? 'Saving…' : 'Save profile'}
            </Button>
            {saving && (
              <span role="status" className="text-sm text-ink-soft">
                Saving your profile…
              </span>
            )}
          </div>
          {saving && <Working />}

          <div aria-live="polite">
            {success && <Alert tone="success">{success}</Alert>}
            {error &&
              (isSessionError(error) ? (
                <SessionExpiredNotice />
              ) : (
                <Alert>{errorMessage(error)}</Alert>
              ))}
          </div>
        </form>
      )}
    </section>
  )
}
