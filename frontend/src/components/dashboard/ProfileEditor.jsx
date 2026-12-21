import { useRef, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import Alert from '../Alert'
import Button from '../Button'
import SessionExpiredNotice from './SessionExpiredNotice'
import { api, errorMessage } from '../../lib/api'
import { isSessionError } from '../../lib/apiErrors'
import {
  normalizeProfile,
  PROFILE_FIELD_MAX_LENGTH,
  profileUpdatePayload,
  validateProfile,
} from '../../lib/profile'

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

  return (
    <section
      aria-labelledby="profile-heading"
      aria-busy={status === 'loading' || saving}
      className="rounded-2xl border border-line bg-surface p-6 sm:p-8"
    >
      <h2 id="profile-heading" className="text-xl">
        Profile
      </h2>
      <p className="mt-2 text-sm text-ink-soft">
        Update the name, course, and interested job role shown on your profile.
      </p>

      {status === 'loading' && (
        <p role="status" className="mt-5 text-ink-soft">
          Loading your profile…
        </p>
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
        <form onSubmit={saveProfile} className="mt-5 space-y-5">
          <div>
            <label htmlFor="profile-full-name" className="block text-sm font-medium">
              Full name
            </label>
            <input
              id="profile-full-name"
              name="full_name"
              type="text"
              autoComplete="name"
              maxLength={PROFILE_FIELD_MAX_LENGTH}
              value={draft.full_name}
              disabled={saving || isSessionError(error)}
              onChange={updateField}
              aria-invalid={showValidation && Boolean(errors.full_name)}
              aria-describedby={showValidation && errors.full_name ? 'profile-name-error' : undefined}
              className="mt-1.5 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base text-ink focus-visible:outline-2 focus-visible:outline-rose disabled:opacity-60"
            />
            {showValidation && errors.full_name && (
              <p id="profile-name-error" className="mt-1.5 text-sm text-red-300">
                {errors.full_name}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="profile-interested-job-role" className="block text-sm font-medium">
              Interested job role
            </label>
            <input
              id="profile-interested-job-role"
              name="interested_job_role"
              type="text"
              autoComplete="off"
              maxLength={PROFILE_FIELD_MAX_LENGTH}
              value={draft.interested_job_role}
              disabled={saving || isSessionError(error)}
              onChange={updateField}
              aria-invalid={showValidation && Boolean(errors.interested_job_role)}
              aria-describedby={showValidation && errors.interested_job_role ? 'profile-role-error' : undefined}
              className="mt-1.5 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base text-ink focus-visible:outline-2 focus-visible:outline-rose disabled:opacity-60"
            />
            {showValidation && errors.interested_job_role && (
              <p id="profile-role-error" className="mt-1.5 text-sm text-red-300">
                {errors.interested_job_role}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="profile-course" className="block text-sm font-medium">
              Course
            </label>
            <input
              id="profile-course"
              name="course"
              type="text"
              autoComplete="off"
              maxLength={PROFILE_FIELD_MAX_LENGTH}
              value={draft.course}
              disabled={saving || isSessionError(error)}
              onChange={updateField}
              aria-invalid={showValidation && Boolean(errors.course)}
              aria-describedby={showValidation && errors.course ? 'profile-course-error' : undefined}
              className="mt-1.5 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base text-ink focus-visible:outline-2 focus-visible:outline-rose disabled:opacity-60"
            />
            {showValidation && errors.course && (
              <p id="profile-course-error" className="mt-1.5 text-sm text-red-300">
                {errors.course}
              </p>
            )}
          </div>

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
