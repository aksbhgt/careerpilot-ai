import { useState } from 'react'
import { api, errorMessage } from '../../lib/api'
import { isSessionError } from '../../lib/apiErrors'
import { celebrate } from '../../lib/confetti'
import Alert from '../Alert'
import Button from '../Button'
import Rise from '../fx/Rise'
import Tilt from '../fx/Tilt'
import Working from '../fx/Working'
import SessionExpiredNotice from './SessionExpiredNotice'

const inputClass =
  'h-12 w-full rounded-none border border-line bg-paper px-3.5 text-base text-ink transition-colors placeholder:text-ink-soft/60 hover:border-bone/40 focus-visible:border-rose focus-visible:outline-none'
const labelClass =
  'mb-2 block font-mono text-xs tracking-[0.09em] text-ink-soft uppercase'

// The rewrite is shown on a bone-coloured sheet, like a printed resume.
function ImprovementReport({ improvement }) {
  if (!improvement) return null

  return (
    <div className="mt-8 space-y-6 border-t border-line pt-8">
      <Tilt max={4}>
        <article className="bg-bone p-6 text-[#14100f] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.8)] sm:p-10">
          <div className="border-b-2 border-[#7a1023] pb-4">
            <p className="font-mono text-xs tracking-[0.09em] text-black/60 uppercase">Improved resume for</p>
            <h3 className="mt-1 text-3xl text-black">{improvement.professional_title}</h3>
            <p className="mt-1 text-sm text-black/65">Target role: {improvement.target_role}</p>
          </div>

          <div className="mt-6 space-y-6">
            {improvement.sections.map((section, index) => (
              <Rise as="section" key={`${section.heading}-${index}`} delay={index * 0.05}>
                <h4 className="font-mono text-xs tracking-[0.09em] text-[#7a1023] uppercase">{section.heading}</h4>
                {section.content && (
                  <p className="mt-2 whitespace-pre-line text-sm leading-6 text-black/75">
                    {section.content}
                  </p>
                )}
                {section.bullets?.length > 0 && (
                  <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-6 text-black/75 marker:text-[#7a1023]">
                    {section.bullets.map((bullet, i) => (
                      <li key={`${bullet}-${i}`}>{typeof bullet === 'string' ? bullet : bullet.text}</li>
                    ))}
                  </ul>
                )}
              </Rise>
            ))}
          </div>
        </article>
      </Tilt>

      <Rise as="section" className="border border-line bg-surface-raised p-5">
        <h4 className="text-lg">What changed</h4>
        <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-6 text-ink-soft marker:text-rose">
          {improvement.change_summary.map((item, i) => (
            <li key={`${item}-${i}`}>{typeof item === 'string' ? item : item.text}</li>
          ))}
        </ul>
      </Rise>

      {improvement.verification_notes?.length > 0 && (
        <Rise as="section" className="border border-rose/50 bg-maroon/30 p-5">
          <h4 className="text-lg">Review before using</h4>
          <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-6 text-ink-soft marker:text-rose">
            {improvement.verification_notes.map((item, i) => (
              <li key={`${item}-${i}`}>{typeof item === 'string' ? item : item.text}</li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-ink-soft">
            Verify every detail and replace placeholders with accurate information before sending this resume.
          </p>
        </Rise>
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
      celebrate()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section aria-labelledby="improvement-heading" className="mt-10 border-t border-line pt-8">
      <h2 id="improvement-heading" className="text-2xl">Resume improvement</h2>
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
          <label htmlFor="improvement-role" className={labelClass}>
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
            className={inputClass}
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
        {saving && <Working />}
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
