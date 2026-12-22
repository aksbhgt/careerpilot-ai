import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { api, errorMessage } from '../../lib/api'
import { isSessionError } from '../../lib/apiErrors'
import { celebrate } from '../../lib/confetti'
import Alert from '../Alert'
import Button from '../Button'
import Rise from '../fx/Rise'
import ScoreRing from '../fx/ScoreRing'
import Tilt from '../fx/Tilt'
import Working from '../fx/Working'
import SessionExpiredNotice from './SessionExpiredNotice'
import ResumeImprovement from './ResumeImprovement'
import { resumeDisplayName } from '../../lib/resumes'

const inputClass =
  'h-12 w-full rounded-none border border-line bg-paper px-3.5 text-base text-ink transition-colors placeholder:text-ink-soft/60 hover:border-bone/40 focus-visible:border-rose focus-visible:outline-none'
const labelClass =
  'mb-2 block font-mono text-xs tracking-[0.09em] text-ink-soft uppercase'

const groupTone = {
  Strengths: 'border-t-emerald-400/70',
  'Areas to improve': 'border-t-amber-400/70',
  'Missing keywords': 'border-t-rose',
  Recommendations: 'border-t-bone/60',
}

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
    <div className="mt-8 space-y-8 border-t border-line pt-8">
      <Tilt>
        <div className="flex flex-wrap items-center gap-6 border border-bone/25 bg-maroon/35 p-6">
          <ScoreRing value={analysis.ats_score} />
          <div className="min-w-0 flex-1 basis-56">
            <p className="font-mono text-xs tracking-[0.09em] text-ink-soft uppercase">ATS-style estimate</p>
            <p className="mt-2 font-display text-2xl font-bold">Target role: {report.target_role}</p>
            <p className="mt-2 text-sm text-ink-soft">An estimate based on this resume and target role, not a guarantee of an employer's ATS result.</p>
          </div>
        </div>
      </Tilt>

      <Rise as="section">
        <h3 className="text-xl">Summary</h3>
        <p className="mt-2 text-sm leading-6 text-ink-soft">{analysis.summary}</p>
      </Rise>

      <section>
        <Rise as="h3" className="text-xl">Section assessment</Rise>
        <ul className="mt-3 space-y-3">
          {analysis.section_assessments.map((item, index) => (
            <Rise as="li" key={`${item.section}-${index}`} delay={index * 0.06} className="border border-line bg-surface-raised p-4 transition-colors hover:border-rose/60">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">{item.section}</p>
                <span className="border border-bone/25 px-2 py-1 font-mono text-[11px] tracking-[0.09em] text-ink-soft uppercase">
                  {item.status.replace(/_/g, ' ')}
                </span>
              </div>
              <p className="mt-2 text-sm leading-6 text-ink-soft">{item.feedback}</p>
            </Rise>
          ))}
        </ul>
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        {groups.map(([heading, items], i) => (
          <Rise as="section" key={heading} delay={(i % 2) * 0.1} className={`border border-line border-t-2 bg-surface-raised p-5 ${groupTone[heading]}`}>
            <h3 className="text-lg">{heading}</h3>
            {items?.length ? (
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-ink-soft marker:text-rose">
                {items.map((item, index) => (
                  <li key={`${item}-${index}`}>{typeof item === 'string' ? item : item.text}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-ink-soft">None identified.</p>
            )}
          </Rise>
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
      celebrate()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <motion.section
      aria-labelledby="analysis-heading"
      initial={{ opacity: 0, y: 30, rotateX: 8 }}
      animate={{ opacity: 1, y: 0, rotateX: 0 }}
      transition={{ duration: 0.7, ease: [0.2, 0.8, 0.2, 1] }}
      style={{ transformOrigin: '50% 0%' }}
      className="border border-bone/25 border-t-4 border-t-brand bg-surface p-6 sm:p-8"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="analysis-heading" className="text-2xl">Resume analysis</h2>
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
        <div>
          <p role="status" className="mt-6 text-sm text-ink-soft">Loading saved analysis…</p>
          <div aria-hidden="true" className="mt-4 space-y-3">
            <div className="h-4 w-2/3 animate-pulse bg-line" />
            <div className="h-4 w-full animate-pulse bg-line" />
          </div>
        </div>
      ) : (
        <>
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="analysis-role" className={labelClass}>Target job role</label>
              <input
                id="analysis-role"
                type="text"
                value={role}
                onChange={(event) => setRole(event.target.value)}
                maxLength={120}
                required
                placeholder="e.g. Python Developer"
                className={inputClass}
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={saving || !role.trim()}>
                {saving ? 'Analysing…' : report ? 'Re-analyse resume' : 'Analyse resume'}
              </Button>
              {report && <span className="text-xs text-ink-soft">A new analysis replaces the saved report only after it succeeds.</span>}
            </div>
            {saving && <Working />}
          </form>
          {report?.analysis && <Report report={report} />}
          <ResumeImprovement
            resume={resume}
            improvement={report?.improved || null}
            onImproved={(data) => setReport((current) => ({ ...current, ...data }))}
          />
        </>
      )}
    </motion.section>
  )
}
