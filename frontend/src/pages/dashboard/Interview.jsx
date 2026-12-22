import { useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import Alert from '../../components/Alert'
import Button from '../../components/Button'
import ConfirmDialog from '../../components/dashboard/ConfirmDialog'
import Field from '../../components/Field'
import Rise from '../../components/fx/Rise'
import ScoreBadge from '../../components/fx/ScoreBadge'
import SplitWords from '../../components/fx/SplitWords'
import Typewriter from '../../components/fx/Typewriter'
import Working from '../../components/fx/Working'
import { api } from '../../lib/api'
import { celebrate } from '../../lib/confetti'
import {
  DIFFICULTY_OPTIONS,
  EXPERIENCE_OPTIONS,
  FOCUS_AREA_OPTIONS,
  INTERVIEW_TYPE_OPTIONS,
  MAX_CUSTOM_FOCUS_CHARS,
  MAX_JOB_DESCRIPTION_CHARS,
  QUESTION_COUNT_OPTIONS,
  ROLE_SUGGESTIONS,
  formatDimensionLabel,
  validateInterviewSetup,
} from '../../lib/interview'

const ease = [0.2, 0.8, 0.2, 1]
const initialForm = {
  role: '',
  level: 'fresher',
  interviewType: 'mixed',
  difficulty: 'balanced',
  count: 10,
  focusAreas: ['Technical knowledge', 'Projects', 'Communication'],
  customFocus: '',
  jobDescription: '',
}
const labelClass = 'mb-2 block font-mono text-xs tracking-[0.09em] text-ink-soft uppercase'
const eyebrow = 'font-mono text-xs tracking-[0.09em] text-ink-soft uppercase'
const chip = 'border border-bone/25 px-2.5 py-1 font-mono text-[11px] tracking-[0.09em] text-ink-soft uppercase'
const selectClass = 'h-12 w-full appearance-none rounded-none border border-line bg-paper px-3.5 pr-10 text-base text-ink transition-colors hover:border-bone/40 focus-visible:border-rose focus-visible:outline-none'

function formatDate(value) {
  if (!value) return ''
  return new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}
function getErrorMessage(error) { return error?.message || 'Something went wrong. Please try again.' }
function scoreLabel(score) {
  if (score >= 8) return 'Strong answer'
  if (score >= 6) return 'Good progress'
  if (score >= 4) return 'Needs improvement'
  return 'Keep practising'
}
function SelectBox({ children, ...props }) {
  return (
    <div className="relative">
      <select {...props} className={`${selectClass} ${props.className || ''}`}>{children}</select>
      <svg viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-ink-soft" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M6 9l6 6 6-6" />
      </svg>
    </div>
  )
}
function Score({ value }) {
  return (
    <div className="flex items-center gap-4">
      <ScoreBadge value={value} />
      <div>
        <p className="font-display text-lg font-bold text-ink">{scoreLabel(value)}</p>
        <p className="text-sm text-ink-soft">Out of 10</p>
      </div>
    </div>
  )
}
function Evaluation({ evaluation }) {
  if (!evaluation) return null
  const dims = evaluation.dimension_scores || {}
  const dimEntries = Object.entries(dims)
  return (
    <section className="mt-6 border border-bone/25 border-t-2 border-t-brand bg-surface-raised p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className={eyebrow}>AI feedback</p>
          <h3 className="mt-1 text-xl">Your evaluation</h3>
        </div>
        <Score value={evaluation.score} />
      </div>

      {dimEntries.length > 0 && (
        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          {dimEntries.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between border border-line bg-paper/40 px-3 py-2 text-sm">
              <span className="text-ink-soft">{formatDimensionLabel(k)}</span>
              <span className="font-semibold text-ink">{v}/10</span>
            </div>
          ))}
        </div>
      )}

      {evaluation.strengths?.length > 0 && (
        <div className="mt-6">
          <h4 className="font-semibold text-ink">What you did well</h4>
          <ul className="mt-2 space-y-2">
            {evaluation.strengths.map((item, index) => (
              <Rise as="li" key={index} delay={index * 0.05} y={10} className="flex gap-2 text-sm text-ink-soft">
                <span className="text-emerald-400">✓</span>{item}
              </Rise>
            ))}
          </ul>
        </div>
      )}

      {evaluation.gaps?.length > 0 && (
        <div className="mt-5">
          <h4 className="font-semibold text-ink">What needs improvement</h4>
          <ul className="mt-2 space-y-2">
            {evaluation.gaps.map((item, index) => (
              <Rise as="li" key={index} delay={index * 0.05} y={10} className="flex gap-2 text-sm text-ink-soft">
                <span className="text-amber-400">•</span>{item}
              </Rise>
            ))}
          </ul>
        </div>
      )}

      {evaluation.missing_concepts?.length > 0 && (
        <div className="mt-5">
          <h4 className="font-semibold text-ink">Missing concepts</h4>
          <div className="mt-2 flex flex-wrap gap-2">
            {evaluation.missing_concepts.map((item, index) => (
              <span key={index} className="border border-line px-2 py-1 text-xs text-ink-soft">{item}</span>
            ))}
          </div>
        </div>
      )}

      <Rise className="mt-5 border-l-2 border-rose bg-maroon/30 p-4">
        <h4 className="font-semibold text-ink">Suggested improved answer</h4>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-ink-soft">{evaluation.improved_answer}</p>
      </Rise>

      {evaluation.honesty_note && <p className="mt-4 text-sm text-amber-300">Note: {evaluation.honesty_note}</p>}
    </section>
  )
}

function HistoryItem({ session, onOpen, active, index }) {
  return (
    <motion.button type="button" onClick={() => onOpen(session.id)} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5, delay: 0.1 + index * 0.06, ease }} whileHover={{ x: 3 }}
      className={`relative block w-full border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose ${active ? 'border-rose bg-maroon/40' : 'border-line bg-surface hover:border-bone/40'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink">{session.role}</p>
          <p className="mt-1 text-xs text-ink-soft">{formatDate(session.created_at)} · {session.question_count || 0} questions</p>
        </div>
        <span className={`shrink-0 border px-2 py-1 font-mono text-[11px] tracking-[0.09em] uppercase ${session.status === 'completed' ? 'border-emerald-400/40 text-emerald-300' : 'border-amber-400/40 text-amber-300'}`}>
          {session.status === 'completed' ? 'Completed' : 'In progress'}
        </span>
      </div>
      {session.overall_score !== null && session.overall_score !== undefined && (
        <p className="mt-3 text-sm text-ink-soft">Overall score: <strong className="text-ink">{session.overall_score}/10</strong></p>
      )}
    </motion.button>
  )
}

function ReportCard({ report }) {
  if (!report) return null
  const dims = Object.entries(report.dimension_averages || {})
  return (
    <section className="mt-8 border border-bone/25 bg-surface-raised p-5 sm:p-6">
      <p className={eyebrow}>Performance report</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h3 className="text-2xl">Session summary</h3>
          <p className="mt-1 text-sm text-ink-soft">{report.summary}</p>
        </div>
        {report.overall_score !== null && report.overall_score !== undefined && <Score value={report.overall_score} />}
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="border border-line bg-paper/40 p-3">
          <p className="text-xs text-ink-soft uppercase tracking-[0.08em]">Progress</p>
          <p className="mt-1 text-lg font-semibold text-ink">{report.answered_count}/{report.question_count} answered</p>
        </div>
        <div className="border border-line bg-paper/40 p-3">
          <p className="text-xs text-ink-soft uppercase tracking-[0.08em]">Completion</p>
          <p className="mt-1 text-lg font-semibold text-ink">{report.completion_percent}%</p>
        </div>
        <div className="border border-line bg-paper/40 p-3">
          <p className="text-xs text-ink-soft uppercase tracking-[0.08em]">Overall</p>
          <p className="mt-1 text-lg font-semibold text-ink">{report.overall_score ?? '—'}/10</p>
        </div>
      </div>

      {dims.length > 0 && (
        <div className="mt-6">
          <h4 className="font-semibold text-ink">Performance by dimension</h4>
          <div className="mt-3 space-y-2">
            {dims.map(([k, v]) => (
              <div key={k}>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-ink-soft">{formatDimensionLabel(k)}</span>
                  <span className="text-ink">{v}/10</span>
                </div>
                <div className="mt-1 h-2 bg-line"><div className="h-full bg-rose" style={{ width: `${(v / 10) * 100}%` }} /></div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-6 grid gap-5 sm:grid-cols-2">
        <div>
          <h4 className="font-semibold text-ink">Strongest areas</h4>
          <ul className="mt-2 space-y-1 text-sm text-ink-soft">{(report.strongest_areas?.length ? report.strongest_areas : ['Answer more questions to identify strengths.']).map((s) => <li key={s}>• {s}</li>)}</ul>
        </div>
        <div>
          <h4 className="font-semibold text-ink">Areas to improve</h4>
          <ul className="mt-2 space-y-1 text-sm text-ink-soft">{(report.weakest_areas?.length ? report.weakest_areas : ['No major weak areas detected yet.']).map((s) => <li key={s}>• {s}</li>)}</ul>
        </div>
      </div>

      {report.questions_to_improve?.length > 0 && (
        <div className="mt-6">
          <h4 className="font-semibold text-ink">Questions needing improvement</h4>
          <ul className="mt-2 space-y-2 text-sm text-ink-soft">
            {report.questions_to_improve.map((q) => (
              <li key={q.index} className="border border-line bg-paper/30 px-3 py-2">
                <span className="font-medium text-ink">Q{q.index + 1} ({q.score}/10):</span> {q.question}
              </li>
            ))}
          </ul>
        </div>
      )}

      {report.recommended_topics?.length > 0 && (
        <div className="mt-6">
          <h4 className="font-semibold text-ink">Recommended topics to practice</h4>
          <div className="mt-2 flex flex-wrap gap-2">
            {report.recommended_topics.map((t, i) => <span key={`${t}-${i}`} className="border border-line px-2 py-1 text-xs text-ink-soft">{t}</span>)}
          </div>
        </div>
      )}

      {report.next_steps?.length > 0 && (
        <div className="mt-6">
          <h4 className="font-semibold text-ink">Actionable next steps</h4>
          <ul className="mt-2 space-y-1 text-sm text-ink-soft">{report.next_steps.map((s, i) => <li key={i}>• {s}</li>)}</ul>
        </div>
      )}
    </section>
  )
}

const LAST_SESSION_KEY = 'careerpilot.interview.lastSessionId'

export default function Interview() {
  const [form, setForm] = useState(initialForm)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [sessions, setSessions] = useState([])
  const [session, setSession] = useState(null)
  const [answer, setAnswer] = useState('')
  const [loading, setLoading] = useState(false)
  const [sessionsLoading, setSessionsLoading] = useState(true)
  const [sessionsError, setSessionsError] = useState('')
  const [creating, setCreating] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const answered = useMemo(() => new Map((session?.answers || []).map((item) => [item.index, item])), [session])
  const nextQuestion = useMemo(() => {
    if (!session) return null
    return session.questions.find((question) => !answered.has(question.index)) || null
  }, [session, answered])

  const refreshSessions = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setSessionsLoading(true)
    setSessionsError('')
    try {
      const result = await api.get('/api/interview/sessions')
      setSessions(result.items || [])
      return result.items || []
    } catch (err) {
      setSessionsError(getErrorMessage(err))
      return null
    } finally {
      if (!silent) setSessionsLoading(false)
    }
  }, [])

  const upsertSessionSummary = useCallback((detail) => {
    if (!detail?.id) return
    setSessions((current) => {
      const summary = {
        id: detail.id,
        role: detail.role,
        level: detail.level,
        focus: detail.focus,
        experience_level: detail.experience_level,
        interview_type: detail.interview_type,
        difficulty: detail.difficulty,
        focus_areas: detail.focus_areas || [],
        status: detail.status,
        question_count: detail.question_count,
        overall_score: detail.overall_score,
        resume_id: detail.resume_id,
        created_at: detail.created_at,
        completed_at: detail.completed_at,
      }
      const next = [summary, ...current.filter((s) => s.id !== detail.id)]
      next.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
      return next
    })
  }, [])

  const openSession = useCallback(async (id, { silent = false } = {}) => {
    if (!id || loading || submitting || cancelling) return
    if (!silent) { setError(''); setNotice('') }
    setAnswer('')
    setLoading(true)
    try {
      const detail = await api.get(`/api/interview/sessions/${id}`)
      setSession(detail)
      upsertSessionSummary(detail)
      try { window.sessionStorage.setItem(LAST_SESSION_KEY, id) } catch { /* ignore */ }
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [loading, submitting, cancelling, upsertSessionSummary])

  useEffect(() => {
    let mounted = true
    async function load() {
      try {
        const result = await api.get('/api/interview/sessions')
        if (!mounted) return
        const items = result.items || []
        setSessions(items)
        setSessionsError('')
        // Restore last opened in-progress/recent session for refresh recovery.
        let lastId = null
        try { lastId = window.sessionStorage.getItem(LAST_SESSION_KEY) } catch { /* ignore */ }
        if (lastId && items.some((s) => s.id === lastId)) {
          setLoading(true)
          try {
            const detail = await api.get(`/api/interview/sessions/${lastId}`)
            if (mounted) setSession(detail)
          } catch {
            // Non-fatal: user can open manually.
          } finally {
            if (mounted) setLoading(false)
          }
        }
      } catch (err) {
        if (mounted) setSessionsError(getErrorMessage(err))
      } finally {
        if (mounted) setSessionsLoading(false)
      }
    }
    load()
    return () => { mounted = false }
  }, [])

  function updateForm(event) {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: name === 'count' ? Number(value) : value }))
  }

  function toggleFocusArea(area) {
    setForm((current) => {
      const has = current.focusAreas.includes(area)
      return { ...current, focusAreas: has ? current.focusAreas.filter((a) => a !== area) : [...current.focusAreas, area] }
    })
  }

  async function createSession(event) {
    event.preventDefault()
    if (creating || cancelling) return
    setError(''); setNotice('')
    const validation = validateInterviewSetup(form)
    if (!validation.ok) { setError(validation.error); return }
    setCreating(true)
    try {
      const created = await api.post('/api/interview/sessions', validation.value)
      const detail = await api.get(`/api/interview/sessions/${created.id}`)
      setSession(detail)
      setAnswer('')
      upsertSessionSummary(detail)
      try { window.sessionStorage.setItem(LAST_SESSION_KEY, detail.id) } catch { /* ignore */ }
      setNotice('Your interview session is ready.')
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setCreating(false)
    }
  }

  function requestCancelSession() {
    if (!session || session.status === 'completed' || submitting || cancelling) return
    setConfirmCancelOpen(true)
  }

  async function confirmCancelSession() {
    if (!session || session.status === 'completed' || submitting || cancelling) return
    setCancelling(true)
    setError(''); setNotice('')
    try {
      await api.delete(`/api/interview/sessions/${session.id}`)
      setSessions((current) => current.filter((s) => s.id !== session.id))
      try {
        const lastId = window.sessionStorage.getItem(LAST_SESSION_KEY)
        if (lastId === session.id) window.sessionStorage.removeItem(LAST_SESSION_KEY)
      } catch { /* ignore */ }
      setSession(null)
      setAnswer('')
      setConfirmCancelOpen(false)
      setNotice('Interview cancelled. Your saved progress for this session was discarded.')
    } catch (err) {
      setError(getErrorMessage(err))
      // If it no longer exists, clear stale local state.
      if (err?.status === 404) {
        setSessions((current) => current.filter((s) => s.id !== session.id))
        setSession(null)
        try { window.sessionStorage.removeItem(LAST_SESSION_KEY) } catch { /* ignore */ }
        setConfirmCancelOpen(false)
      }
    } finally {
      setCancelling(false)
    }
  }

  async function submitAnswer(event) {
    event.preventDefault()
    if (submitting || creating || loading || !session || !nextQuestion || !answer.trim()) return
    setError(''); setNotice(''); setSubmitting(true)
    try {
      await api.post(`/api/interview/sessions/${session.id}/answers`, {
        question_index: nextQuestion.index,
        answer: answer.trim(),
      })
      const updated = await api.get(`/api/interview/sessions/${session.id}`)
      setSession(updated)
      upsertSessionSummary(updated)
      setAnswer('')
      setNotice('Your answer has been evaluated and saved.')
      const latest = (updated.answers || []).find((item) => item.index === nextQuestion.index)
      if (updated.status === 'completed' || latest?.evaluation?.score >= 8) celebrate()
    } catch (err) {
      setError(getErrorMessage(err))
      // Refresh session state so UI reflects server truth after network/claim conflicts.
      try {
        const latest = await api.get(`/api/interview/sessions/${session.id}`)
        setSession(latest)
        upsertSessionSummary(latest)
      } catch { /* keep original error visible */ }
    } finally {
      setSubmitting(false)
    }
  }

  const completedCount = answered.size
  const totalCount = session?.questions?.length || 0
  const isCompleted = session?.status === 'completed'
  const progressPercent = totalCount ? Math.round((completedCount / totalCount) * 100) : 0

  return (
    <div className="mx-auto w-full max-w-6xl space-y-7 pb-10">
      <header>
        <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }} className={eyebrow}>Career preparation</motion.p>
        <SplitWords as="h1" text="Interview prep" className="mt-2 text-4xl sm:text-6xl" />
        <motion.p initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.25, ease }} className="mt-3 max-w-2xl text-base leading-7 text-ink-soft">
          Practice structured, role-specific interview questions and get clear feedback on every answer.
        </motion.p>
      </header>

      {error && <Alert>{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <ConfirmDialog
        open={confirmCancelOpen}
        title="Cancel this interview?"
        confirmLabel="Cancel interview"
        busyLabel="Cancelling…"
        busy={cancelling}
        onConfirm={confirmCancelSession}
        onCancel={() => { if (!cancelling) setConfirmCancelOpen(false) }}
      >
        <p>This will end the active interview and discard the saved progress for this session. This can&apos;t be undone.</p>
        <p className="text-sm text-ink-soft">Completed interviews and reports are not affected.</p>
      </ConfirmDialog>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <AnimatePresence mode="wait">
            {!session && (
              <motion.section key="new" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20, transition: { duration: 0.2 } }} transition={{ duration: 0.7, ease }} className="border border-bone/25 border-t-4 border-t-brand bg-surface p-5 sm:p-7">
                <div>
                  <p className={eyebrow}>New practice session</p>
                  <h2 className="mt-2 text-2xl">Set up your interview</h2>
                  <p className="mt-2 text-sm text-ink-soft">Choose a role and a few preferences. We’ll generate a focused practice session.</p>
                </div>

                <form onSubmit={createSession} className="mt-6 space-y-5">
                  <div>
                    <Field label="Target job role" name="role" value={form.role} onChange={updateForm} minLength={2} maxLength={100} required placeholder="e.g. Frontend Developer" list="role-suggestions" />
                    <datalist id="role-suggestions">{ROLE_SUGGESTIONS.map((r) => <option key={r} value={r} />)}</datalist>
                    <p className="mt-2 text-xs text-ink-soft">Pick a suggestion or type your own role.</p>
                  </div>

                  <div className="grid gap-5 sm:grid-cols-2">
                    <div>
                      <label htmlFor="level" className={labelClass}>Experience</label>
                      <SelectBox id="level" name="level" value={form.level} onChange={updateForm}>
                        {EXPERIENCE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </SelectBox>
                    </div>
                    <div>
                      <label htmlFor="interviewType" className={labelClass}>Interview type</label>
                      <SelectBox id="interviewType" name="interviewType" value={form.interviewType} onChange={updateForm}>
                        {INTERVIEW_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </SelectBox>
                    </div>
                  </div>

                  <div className="grid gap-5 sm:grid-cols-2">
                    <div>
                      <label htmlFor="difficulty" className={labelClass}>Difficulty</label>
                      <SelectBox id="difficulty" name="difficulty" value={form.difficulty} onChange={updateForm}>
                        {DIFFICULTY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </SelectBox>
                      <p className="mt-2 text-xs text-ink-soft">Default: Balanced.</p>
                    </div>
                    <div>
                      <label htmlFor="count" className={labelClass}>Number of questions</label>
                      <SelectBox id="count" name="count" value={form.count} onChange={updateForm}>
                        {QUESTION_COUNT_OPTIONS.map((count) => <option key={count} value={count}>{count} questions</option>)}
                      </SelectBox>
                      <p className="mt-2 text-xs text-ink-soft">Default: 10.</p>
                    </div>
                  </div>

                  <div>
                    <p className={labelClass}>Focus areas (optional)</p>
                    <div className="flex flex-wrap gap-2">
                      {FOCUS_AREA_OPTIONS.map((area) => {
                        const selected = form.focusAreas.includes(area)
                        return (
                          <button key={area} type="button" onClick={() => toggleFocusArea(area)} aria-pressed={selected}
                            className={`border px-3 py-2 text-sm transition-colors ${selected ? 'border-rose bg-maroon/40 text-ink' : 'border-line bg-paper text-ink-soft hover:border-bone/40'}`}>
                            {area}
                          </button>
                        )
                      })}
                    </div>
                    <div className="mt-3">
                      <Field label="Custom focus (optional)" name="customFocus" value={form.customFocus} onChange={updateForm} maxLength={MAX_CUSTOM_FOCUS_CHARS} placeholder="e.g. REST APIs, SQL joins" />
                    </div>
                  </div>

                  <div className="border border-line bg-paper/30">
                    <button type="button" className="flex w-full items-center justify-between px-4 py-3 text-left" onClick={() => setShowAdvanced((v) => !v)} aria-expanded={showAdvanced}>
                      <span>
                        <span className="block font-medium text-ink">Job description (optional)</span>
                        <span className="block text-sm text-ink-soft">Paste a JD to get more relevant questions.</span>
                      </span>
                      <span className="text-ink-soft">{showAdvanced ? '−' : '+'}</span>
                    </button>
                    {showAdvanced && (
                      <div className="border-t border-line px-4 py-4">
                        <label htmlFor="jobDescription" className={labelClass}>Job description</label>
                        <textarea id="jobDescription" name="jobDescription" value={form.jobDescription} onChange={updateForm} maxLength={MAX_JOB_DESCRIPTION_CHARS} rows={6}
                          placeholder="Paste the job description here (responsibilities, required skills, tools)..."
                          className="w-full resize-y rounded-none border border-line bg-paper px-4 py-3 text-sm leading-6 text-ink placeholder:text-ink-soft/60 focus-visible:border-rose focus-visible:outline-none" />
                        <div className="mt-2 flex items-center justify-between text-xs text-ink-soft">
                          <span>Used only to pick relevant topics. Don’t include sensitive personal info.</span>
                          <span>{form.jobDescription.length}/{MAX_JOB_DESCRIPTION_CHARS}</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <Button type="submit" size="lg" disabled={creating || !form.role.trim()}>
                      {creating ? 'Generating questions…' : 'Start interview'}
                    </Button>
                    <p className="text-xs text-ink-soft">Questions tailored to your role, experience, and selected preferences.</p>
                  </div>
                  {creating && <Working />}
                </form>
              </motion.section>
            )}
          </AnimatePresence>

          {session && (
            <motion.section initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease }} className="border border-bone/25 border-t-4 border-t-brand bg-surface p-5 sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className={eyebrow}>Interview session</p>
                  <h2 className="mt-1 text-2xl">{session.role}</h2>
                  <p className="mt-1 text-sm text-ink-soft">
                    {(session.experience_level || session.level || 'fresher').replaceAll('_', ' ')} · {(session.interview_type || session.focus || 'mixed')} · {(session.difficulty || 'balanced')}
                  </p>
                  {session.focus_areas?.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">{session.focus_areas.slice(0, 6).map((a) => <span key={a} className={chip}>{a}</span>)}</div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!isCompleted && (
                    <Button
                      variant="secondary"
                      onClick={requestCancelSession}
                      disabled={cancelling || submitting || loading}
                    >
                      Cancel interview
                    </Button>
                  )}
                  <Button variant="secondary" onClick={() => { setSession(null); setAnswer(''); setError(''); setNotice(''); try { window.sessionStorage.removeItem(LAST_SESSION_KEY) } catch {} }}>New session</Button>
                </div>
              </div>

              <div className="mt-6">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="font-medium text-ink">Progress</span>
                  <span className="text-ink-soft" aria-live="polite">{completedCount} of {totalCount} answered ({progressPercent}%)</span>
                </div>
                <div className="mt-3 h-2.5 w-full overflow-hidden bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={totalCount} aria-valuenow={completedCount} aria-label="Interview progress">
                  <motion.div className="h-full bg-rose" initial={{ width: 0 }} animate={{ width: `${progressPercent}%` }} transition={{ duration: 0.35, ease }} />
                </div>
                <p className="mt-2 text-xs text-ink-soft">{isCompleted ? 'Session completed.' : nextQuestion ? `Next: question ${nextQuestion.index + 1} of ${totalCount}.` : 'Loading next step…'}</p>
              </div>

              {loading ? (
                <p className="mt-8 text-sm text-ink-soft">Loading session…</p>
              ) : isCompleted ? (
                <div className="mt-8">
                  <div className="bg-bone p-6 text-[#14100f] sm:p-8">
                    <p className="font-mono text-xs tracking-[0.09em] text-black/60 uppercase">Interview completed</p>
                    <h3 className="mt-2 text-3xl text-black">Session complete</h3>
                    <p className="mt-2 text-sm text-black/70">Here’s your performance report based on the answers you submitted.</p>
                  </div>
                  <ReportCard report={session.report} />
                </div>
              ) : nextQuestion ? (
                <div className="mt-8">
                  <AnimatePresence mode="wait">
                    <motion.div key={nextQuestion.index} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.25 }}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className={eyebrow}>Question {nextQuestion.index + 1} of {totalCount}</span>
                        <div className="flex gap-2">
                          <span className={`${chip} capitalize`}>{nextQuestion.category}</span>
                          <span className={`${chip} capitalize`}>{nextQuestion.difficulty}</span>
                        </div>
                      </div>
                      <h3 className="mt-4 text-2xl leading-9 sm:text-3xl sm:leading-10"><Typewriter text={nextQuestion.text} /></h3>

                      <form onSubmit={submitAnswer} className="mt-6">
                        <label htmlFor="answer" className={labelClass}>Your answer</label>
                        <textarea id="answer" name="answer" value={answer} onChange={(event) => setAnswer(event.target.value)} maxLength={2000} rows={8} required disabled={submitting}
                          aria-describedby="answer-help answer-count"
                          placeholder="Write your answer here. Be specific, explain your reasoning, and include examples where possible."
                          className="min-h-40 w-full resize-y rounded-none border border-line bg-paper px-4 py-3 text-base leading-7 text-ink transition-colors placeholder:text-ink-soft/60 hover:border-bone/40 focus-visible:border-rose focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-70" />
                        <div className="mt-2 h-1 w-full bg-line" aria-hidden="true">
                          <div className={`h-full transition-all duration-300 ${answer.length > 1800 ? 'bg-amber-400' : 'bg-rose'}`} style={{ width: `${Math.min(100, (answer.length / 2000) * 100)}%` }} />
                        </div>
                        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <p id="answer-help" className="text-xs text-ink-soft">Tip: structure your answer (context → action → result) and be honest about assumptions.</p>
                            <p id="answer-count" className="mt-1 text-xs text-ink-soft" aria-live="polite">{answer.length}/2000 characters</p>
                          </div>
                          <Button type="submit" disabled={submitting || loading || !answer.trim()}>
                            {submitting ? 'Evaluating answer…' : 'Submit answer'}
                          </Button>
                        </div>
                        {submitting && <Working />}
                      </form>
                    </motion.div>
                  </AnimatePresence>
                </div>
              ) : (
                <p className="mt-8 text-sm text-ink-soft">No unanswered questions remain. Reload this session to check its final status.</p>
              )}
            </motion.section>
          )}

          {session?.answers?.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-2xl">Your answers & feedback</h2>
                {!isCompleted && session.report && <span className="text-sm text-ink-soft">{session.report.answered_count}/{session.report.question_count} answered</span>}
              </div>
              {session.answers.map((item) => {
                const question = session.questions.find((q) => q.index === item.index)
                return (
                  <Rise as="article" key={item.index} className="border border-line bg-surface p-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className={eyebrow}>Question {item.index + 1}</p>
                      {question?.category && <span className={`${chip} capitalize`}>{question.category}</span>}
                    </div>
                    <h3 className="mt-2 text-xl leading-7">{question?.text || 'Interview question'}</h3>
                    <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-ink-soft">{item.answer}</p>
                    <Evaluation evaluation={item.evaluation} />
                    {question?.hint && (
                      <div className="mt-4 border border-line bg-surface-raised p-4">
                        <p className={eyebrow}>What a strong answer should cover</p>
                        <p className="mt-2 text-sm leading-6 text-ink-soft">{question.hint}</p>
                      </div>
                    )}
                  </Rise>
                )
              })}
              {!isCompleted && session.report && <ReportCard report={session.report} />}
            </section>
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <section className="border border-line bg-surface p-5">
            <h2 className="text-xl">Your sessions</h2>
            <p className="mt-1 text-sm text-ink-soft">Open saved sessions to review questions, feedback, and reports.</p>
            {sessionsLoading ? (
              <div>
                <p className="mt-5 text-sm text-ink-soft">Loading sessions…</p>
                <div aria-hidden="true" className="mt-3 space-y-3"><div className="h-14 animate-pulse bg-line" /><div className="h-14 animate-pulse bg-line" /></div>
              </div>
            ) : sessionsError ? (
              <div className="mt-5">
                <p role="alert" className="text-sm text-red-300">{sessionsError}</p>
                <Button variant="secondary" className="mt-3" onClick={refreshSessions}>Try again</Button>
              </div>
            ) : sessions.length > 0 ? (
              <div className="mt-5 space-y-3">{sessions.map((item, i) => <HistoryItem key={item.id} session={item} index={i} active={session?.id === item.id} onOpen={openSession} />)}</div>
            ) : (
              <p className="mt-5 border border-dashed border-line p-4 text-sm text-ink-soft">No interview sessions saved yet. Create your first practice session to get started.</p>
            )}
          </section>

          <section className="border border-line bg-surface p-5">
            <h2 className="text-xl">Practice tips</h2>
            <ul className="mt-3 space-y-3 text-sm leading-6 text-ink-soft">
              {['Answer in your own words, not memorized scripts.', 'Use real examples from projects or coursework.', 'Be honest about what you know and what you are learning.', 'Review feedback before starting the next session.'].map((tip, i) => (
                <Rise as="li" key={tip} delay={i * 0.06} y={10} className="flex gap-3"><span aria-hidden="true" className="mt-2 size-1.5 shrink-0 bg-rose" /><span>{tip}</span></Rise>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  )
}
