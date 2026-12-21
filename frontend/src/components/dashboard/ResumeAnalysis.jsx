import { useEffect, useState } from 'react'
import { api, errorMessage } from '../../lib/api'
import { isSessionError } from '../../lib/apiErrors'
import Alert from '../Alert'
import Button from '../Button'
import SessionExpiredNotice from './SessionExpiredNotice'
import ResumeImprovement from './ResumeImprovement'
import { resumeDisplayName } from '../../lib/resumes'

function Report({ report }) {
  const analysis = report?.analysis
  if (!analysis) return null

  const groups = [
    ['Strengths', analysis.strengths],
    ['Areas to improve', analysis.weaknesses],
    ['Missing keywords', analysis.missing_keywords],
    ['Recommendations', analysis.recommendations],
  ]

  return (
    <div className="mt-6 space-y-6 border-t border-line pt-6">
      <div className="flex flex-wrap items-center gap-4">
        <div>
          <p className="text-sm text-ink-soft">ATS-style estimate</p>
          <p className="text-4xl font-semibold tabular-nums">{analysis.ats_score}<span className="text-xl text-ink-soft">/100</span></p>
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-medium">Target role: {report.target_role}</p>
          <p className="mt-1 text-sm text-ink-soft">An estimate based on this resume and target role, not a guarantee of an employer's ATS result.</p>
        </div>
      </div>

      <section>
        <h3 className="font-semibold">Summary</h3>
        <p className="mt-2 text-sm leading-6 text-ink-soft">{analysis.summary}</p>
      </section>

      <section>
        <h3 className="font-semibold">Section assessment</h3>
        <ul className="mt-3 space-y-3">
          {analysis.section_assessments.map((item, index) => (
            <li key={`${item.section}-${index}`} className="rounded-lg bg-surface-muted p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">{item.section}</p>
                <span className="rounded-full bg-surface px-2.5 py-1 text-xs font-medium capitalize text-ink-soft">
                  {item.status.replace(/_/g, ' ')}
                </span>
              </div>
              <p className="mt-2 text-sm leading-6 text-ink-soft">{item.feedback}</p>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-6 sm:grid-cols-2">
        {groups.map(([heading, items]) => (
          <section key={heading}>
            <h3 className="font-semibold">{heading}</h3>
            {items?.length ? (
              <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-6 text-ink-soft">
                {items.map((item, index) => (
                  <li key={`${item}-${index}`}>{typeof item === 'string' ? item : item.text}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-ink-soft">None identified.</p>
            )}
          </section>
        ))}
      </div>
    </div>
  )
}

export default function ResumeAnalysis({ resume, onClose }) {
  const [role, setRole] = useState('')
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    let active = true

    api.get(`/api/resume/${resume.id}`)
      .then((data) => {
        if (!active) return
        setReport(data.analysis || data.improved ? data : null)
        setRole(data.target_role || data.improved?.target_role || '')
      })
      .catch((err) => active && setError(err))
      .finally(() => active && setLoading(false))

    return () => {
      active = false
    }
  }, [resume.id])

  async function handleSubmit(event) {
    event.preventDefault()
    if (saving || !role.trim()) return

    setSaving(true)
    setError(null)
    try {
      const data = await api.post(`/api/resume/${resume.id}/analyze`, { role: role.trim() })
      const saved = data.analysis || data.improved
        ? data
        : await api.get(`/api/resume/${resume.id}`)
      setReport((current) => ({
        ...saved,
        improved: current?.improved ?? saved.improved ?? null,
      }))
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section aria-labelledby="analysis-heading" className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="analysis-heading" className="text-xl">Resume analysis</h2>
          <p className="mt-1 text-sm text-ink-soft">{resumeDisplayName(resume.original_filename, resume.file_type)} · Uploaded {resume.created_at ? new Date(resume.created_at).toLocaleDateString('en-IN') : ''}</p>
        </div>
        <Button variant="ghost" onClick={onClose}>Close</Button>
      </div>

      {error && (
        <div className="mt-5">
          {isSessionError(error) ? <SessionExpiredNotice /> : <Alert>{errorMessage(error)}</Alert>}
        </div>
      )}

      {loading ? (
        <p role="status" className="mt-6 text-sm text-ink-soft">Loading saved analysis…</p>
      ) : (
        <>
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="analysis-role" className="mb-2 block text-sm font-medium">Target job role</label>
              <input
                id="analysis-role"
                type="text"
                value={role}
                onChange={(event) => setRole(event.target.value)}
                maxLength={120}
                required
                placeholder="e.g. Python Developer"
                className="h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={saving || !role.trim()}>
                {saving ? 'Analysing…' : report ? 'Re-analyse resume' : 'Analyse resume'}
              </Button>
              {report && <span className="text-xs text-ink-soft">A new analysis replaces the saved report only after it succeeds.</span>}
            </div>
          </form>
          {report?.analysis && <Report report={report} />}
          <ResumeImprovement
            resume={resume}
            improvement={report?.improved || null}
            onImproved={(data) => setReport((current) => ({ ...current, ...data }))}
          />
        </>
      )}
    </section>
  )
}
