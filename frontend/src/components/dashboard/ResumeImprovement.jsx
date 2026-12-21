import { useState } from 'react'
import { api, errorMessage } from '../../lib/api'
import { isSessionError } from '../../lib/apiErrors'
import Alert from '../Alert'
import Button from '../Button'
import SessionExpiredNotice from './SessionExpiredNotice'

function ImprovementReport({ improvement }) {
  if (!improvement) return null

  return (
    <div className="mt-6 space-y-6 border-t border-line pt-6">
      <div>
        <p className="text-sm text-ink-soft">Improved resume for</p>
        <h3 className="mt-1 text-lg font-semibold">{improvement.professional_title}</h3>
        <p className="mt-1 text-sm text-ink-soft">Target role: {improvement.target_role}</p>
      </div>

      <div className="space-y-5">
        {improvement.sections.map((section, index) => (
          <section key={`${section.heading}-${index}`}>
            <h4 className="font-semibold">{section.heading}</h4>
            {section.content && (
              <p className="mt-2 whitespace-pre-line text-sm leading-6 text-ink-soft">
                {section.content}
              </p>
            )}
            {section.bullets?.length > 0 && (
              <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-6 text-ink-soft">
                {section.bullets.map((bullet, i) => (
                  <li key={`${bullet}-${i}`}>{typeof bullet === 'string' ? bullet : bullet.text}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      <section>
        <h4 className="font-semibold">What changed</h4>
        <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-6 text-ink-soft">
          {improvement.change_summary.map((item, i) => (
            <li key={`${item}-${i}`}>{typeof item === 'string' ? item : item.text}</li>
          ))}
        </ul>
      </section>

      {improvement.verification_notes?.length > 0 && (
        <section className="rounded-lg bg-brand-soft/50 p-4">
          <h4 className="font-semibold">Review before using</h4>
          <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-6 text-ink-soft">
            {improvement.verification_notes.map((item, i) => (
              <li key={`${item}-${i}`}>{typeof item === 'string' ? item : item.text}</li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-ink-soft">
            Verify every detail and replace placeholders with accurate information before sending this resume.
          </p>
        </section>
      )}
    </div>
  )
}

export default function ResumeImprovement({ resume, improvement, onImproved }) {
  const [role, setRole] = useState(improvement?.target_role || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [exporting, setExporting] = useState(null)
  const [exportError, setExportError] = useState(null)

  async function handleExport(format) {
    if (exporting || !improvement) return

    setExporting(format)
    setExportError(null)

    try {
      const blob = await api.download(
        `/api/resume/${resume.id}/export.${format}`,
      )
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `careerpilot-resume-${resume.id}.${format}`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      setExportError(err)
    } finally {
      setExporting(null)
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (saving || !role.trim()) return

    setSaving(true)
    setError(null)
    try {
      const data = await api.post(`/api/resume/${resume.id}/improve`, { role: role.trim() })
      onImproved(data)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section aria-labelledby="improvement-heading" className="mt-8 border-t border-line pt-8">
      <h2 id="improvement-heading" className="text-xl">Resume improvement</h2>
      <p className="mt-1 text-sm leading-6 text-ink-soft">
        Create a role-tailored rewrite using information from your uploaded resume.
        Review all details before using it.
      </p>

      {error && (
        <div className="mt-5">
          {isSessionError(error) ? <SessionExpiredNotice /> : <Alert>{errorMessage(error)}</Alert>}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div>
          <label htmlFor="improvement-role" className="mb-2 block text-sm font-medium">
            Target job role
          </label>
          <input
            id="improvement-role"
            type="text"
            value={role}
            onChange={(event) => setRole(event.target.value)}
            maxLength={100}
            minLength={2}
            required
            placeholder="e.g. Python Developer"
            className="h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={saving || !role.trim()}>
            {saving ? 'Improving…' : improvement ? 'Regenerate improved resume' : 'Improve resume'}
          </Button>
          {improvement && (
            <span className="text-xs text-ink-soft">
              The saved version is replaced only after a successful improvement.
            </span>
          )}
        </div>
      </form>

      {improvement && (
        <div className="mt-6">
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              disabled={exporting !== null}
              onClick={() => handleExport('pdf')}
            >
              {exporting === 'pdf' ? 'Preparing PDF…' : 'Export PDF'}
            </Button>
            <Button
              type="button"
              disabled={exporting !== null}
              onClick={() => handleExport('docx')}
            >
              {exporting === 'docx' ? 'Preparing Word document…' : 'Export DOCX'}
            </Button>
          </div>
          {exportError && (
            <div className="mt-3">
              {isSessionError(exportError)
                ? <SessionExpiredNotice />
                : <Alert>{errorMessage(exportError)}</Alert>}
            </div>
          )}
        </div>
      )}

      <ImprovementReport improvement={improvement} />
    </section>
  )
}
