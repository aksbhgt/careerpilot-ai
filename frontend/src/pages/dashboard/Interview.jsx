import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/api'

// Keep AI-dependent actions unavailable until a zero-cost, privacy-acceptable provider exists.
const AI_AVAILABLE = false

const initialForm = {
  role: '',
  level: 'fresher',
  focus: 'mixed',
  count: 8,
}

function formatDate(value) {
  if (!value) return ''
  return new Date(value).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function getErrorMessage(error) {
  return error?.message || 'Something went wrong. Please try again.'
}

function scoreLabel(score) {
  if (score >= 8) return 'Strong answer'
  if (score >= 6) return 'Good progress'
  if (score >= 4) return 'Needs improvement'
  return 'Keep practising'
}

function Score({ value }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-ink text-2xl font-semibold text-white">
        {Math.round(value)}
      </div>
      <div>
        <p className="font-semibold text-ink">{scoreLabel(value)}</p>
        <p className="text-sm text-ink-soft">Out of 10</p>
      </div>
    </div>
  )
}

function Evaluation({ evaluation }) {
  if (!evaluation) return null

  return (
    <section className="mt-6 rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-soft">
            AI feedback
          </p>
          <h3 className="mt-1 text-lg font-semibold text-ink">Your evaluation</h3>
        </div>
        <Score value={evaluation.score} />
      </div>

      {evaluation.strengths?.length > 0 && (
        <div className="mt-6">
          <h4 className="font-semibold text-ink">What you did well</h4>
          <ul className="mt-2 space-y-2">
            {evaluation.strengths.map((item, index) => (
              <li key={index} className="flex gap-2 text-sm text-ink-soft">
                <span className="text-emerald-600">✓</span>
                {item}
              </li>
            ))}
          </ul>
        </div>
      )}

      {evaluation.gaps?.length > 0 && (
        <div className="mt-5">
          <h4 className="font-semibold text-ink">Areas to improve</h4>
          <ul className="mt-2 space-y-2">
            {evaluation.gaps.map((item, index) => (
              <li key={index} className="flex gap-2 text-sm text-ink-soft">
                <span className="text-amber-600">•</span>
                {item}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-5 rounded-xl bg-surface-muted p-4">
        <h4 className="font-semibold text-ink">Improved answer</h4>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-ink-soft">
          {evaluation.improved_answer}
        </p>
      </div>

      {evaluation.honesty_note && (
        <p className="mt-4 text-sm text-amber-700">
          Note: {evaluation.honesty_note}
        </p>
      )}
    </section>
  )
}

function HistoryItem({ session, onOpen, active }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(session.id)}
      className={`w-full rounded-xl border p-4 text-left transition ${
        active
          ? 'border-ink bg-surface-muted'
          : 'border-line bg-surface hover:border-ink/40'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink">{session.role}</p>
          <p className="mt-1 text-xs text-ink-soft">
            {formatDate(session.created_at)} · {session.question_count || 0} questions
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${
            session.status === 'completed'
              ? 'bg-emerald-50 text-emerald-700'
              : 'bg-amber-50 text-amber-700'
          }`}
        >
          {session.status === 'completed' ? 'Completed' : 'In progress'}
        </span>
      </div>
      {session.overall_score !== null && session.overall_score !== undefined && (
        <p className="mt-3 text-sm text-ink-soft">
          Overall score: <strong className="text-ink">{session.overall_score}/10</strong>
        </p>
      )}
    </button>
  )
}

export default function Interview() {
  const [form, setForm] = useState(initialForm)
  const [sessions, setSessions] = useState([])
  const [session, setSession] = useState(null)
  const [answer, setAnswer] = useState('')
  const [loading, setLoading] = useState(false)
  const [sessionsLoading, setSessionsLoading] = useState(true)
  const [sessionsError, setSessionsError] = useState('')
  const [creating, setCreating] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const answered = useMemo(
    () => new Map((session?.answers || []).map((item) => [item.index, item])),
    [session],
  )

  const nextQuestion = useMemo(() => {
    if (!session) return null
    return session.questions.find((question) => !answered.has(question.index)) || null
  }, [session, answered])

  const refreshSessions = useCallback(async () => {
    setSessionsLoading(true)
    setSessionsError('')
    try {
      const result = await api.get('/api/interview/sessions')
      setSessions(result.items || [])
    } catch (err) {
      setSessionsError(getErrorMessage(err))
    } finally {
      setSessionsLoading(false)
    }
  }, [])

  useEffect(() => {
    let mounted = true

    async function load() {
      try {
        const result = await api.get('/api/interview/sessions')
        if (mounted) {
          setSessions(result.items || [])
          setSessionsError('')
        }
      } catch (err) {
        if (mounted) setSessionsError(getErrorMessage(err))
      } finally {
        if (mounted) setSessionsLoading(false)
      }
    }

    load()
    return () => {
      mounted = false
    }
  }, [])

  function updateForm(event) {
    const { name, value } = event.target
    setForm((current) => ({
      ...current,
      [name]: name === 'count' ? Number(value) : value,
    }))
  }

  async function createSession(event) {
    event.preventDefault()
    if (!AI_AVAILABLE) return
    setError('')
    setNotice('')
    setCreating(true)

    try {
      const created = await api.post('/api/interview/sessions', form)
      const detail = await api.get(`/api/interview/sessions/${created.id}`)
      setSession(detail)
      setAnswer('')
      await refreshSessions()
      setNotice('Your interview session is ready.')
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setCreating(false)
    }
  }

  async function openSession(id) {
    setError('')
    setNotice('')
    setAnswer('')
    setLoading(true)

    try {
      const detail = await api.get(`/api/interview/sessions/${id}`)
      setSession(detail)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  async function submitAnswer(event) {
    event.preventDefault()
    if (!AI_AVAILABLE || !session || !nextQuestion || !answer.trim()) return

    setError('')
    setNotice('')
    setSubmitting(true)

    try {
      await api.post(`/api/interview/sessions/${session.id}/answers`, {
        question_index: nextQuestion.index,
        answer: answer.trim(),
      })

      const updated = await api.get(`/api/interview/sessions/${session.id}`)
      setSession(updated)
      setAnswer('')
      await refreshSessions()
      setNotice('Your answer has been evaluated and saved.')
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  const completedCount = answered.size
  const totalCount = session?.questions?.length || 0
  const isCompleted = session?.status === 'completed'

  return (
    <div className="mx-auto w-full max-w-6xl space-y-7 pb-10">
      <header>
        <p className="text-sm font-medium text-ink-soft">Career preparation</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-ink">
          Interview prep
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-ink-soft">
          Review saved interview sessions, questions, answers, and results. AI-generated questions
          and evaluations are currently unavailable.
        </p>
      </header>

      <div
        role="status"
        className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
      >
        AI features are unavailable right now. Saved sessions can still be reviewed. Starting
        sessions and submitting answers are disabled until AI becomes available.
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          {notice}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <main className="min-w-0 space-y-6">
          {!session && (
            <section className="rounded-2xl border border-line bg-surface p-5 sm:p-7">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-soft">
                  New practice session
                </p>
                <h2 className="mt-2 text-xl font-semibold text-ink">
                  Prepare for your target role
                </h2>
                <p className="mt-2 text-sm text-ink-soft">
                  AI question generation is unavailable. Existing saved sessions can still be
                  reviewed here.
                </p>
              </div>

              <form onSubmit={createSession} className="mt-6 space-y-5">
                <div>
                  <label htmlFor="role" className="mb-2 block text-sm font-medium text-ink">
                    Target job role
                  </label>
                  <input
                    id="role"
                    name="role"
                    value={form.role}
                    onChange={updateForm}
                    minLength={2}
                    maxLength={100}
                    required
                    placeholder="e.g. Python Developer"
                    className="w-full rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink outline-none transition placeholder:text-ink-soft/60 focus:border-ink"
                  />
                </div>

                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="level" className="mb-2 block text-sm font-medium text-ink">
                      Experience level
                    </label>
                    <select
                      id="level"
                      name="level"
                      value={form.level}
                      onChange={updateForm}
                      className="w-full rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink outline-none focus:border-ink"
                    >
                      <option value="intern">Intern</option>
                      <option value="fresher">Fresher</option>
                      <option value="junior">Junior</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="focus" className="mb-2 block text-sm font-medium text-ink">
                      Interview focus
                    </label>
                    <select
                      id="focus"
                      name="focus"
                      value={form.focus}
                      onChange={updateForm}
                      className="w-full rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink outline-none focus:border-ink"
                    >
                      <option value="mixed">Technical + HR</option>
                      <option value="technical">Technical</option>
                      <option value="hr">HR</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="count" className="mb-2 block text-sm font-medium text-ink">
                    Number of questions
                  </label>
                  <select
                    id="count"
                    name="count"
                    value={form.count}
                    onChange={updateForm}
                    className="w-full rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink outline-none focus:border-ink sm:max-w-xs"
                  >
                    {[5, 6, 7, 8, 9, 10].map((count) => (
                      <option key={count} value={count}>{count} questions</option>
                    ))}
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={!AI_AVAILABLE || creating || !form.role.trim()}
                  className="inline-flex min-h-12 items-center justify-center rounded-xl bg-ink px-6 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {creating ? 'Generating questions…' : 'Start interview'}
                </button>
              </form>
            </section>
          )}

          {session && (
            <section className="rounded-2xl border border-line bg-surface p-5 sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-soft">
                    Interview session
                  </p>
                  <h2 className="mt-1 text-xl font-semibold text-ink">{session.role}</h2>
                  <p className="mt-1 text-sm capitalize text-ink-soft">
                    {session.level} · {session.focus}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSession(null)
                    setAnswer('')
                    setError('')
                    setNotice('')
                  }}
                  className="rounded-lg border border-line px-3 py-2 text-sm font-medium text-ink transition hover:bg-surface-muted"
                >
                  New session
                </button>
              </div>

              <div className="mt-6">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-ink">Your progress</span>
                  <span className="text-ink-soft">
                    {completedCount} of {totalCount} answered
                  </span>
                </div>
                <div
                  className="mt-2 h-2 overflow-hidden rounded-full bg-surface-muted"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={totalCount}
                  aria-valuenow={completedCount}
                  aria-label="Interview progress"
                >
                  <div
                    className="h-full rounded-full bg-ink transition-all"
                    style={{
                      width: `${totalCount ? (completedCount / totalCount) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>

              {loading ? (
                <p className="mt-8 text-sm text-ink-soft">Loading session…</p>
              ) : isCompleted ? (
                <div className="mt-8 rounded-2xl bg-surface-muted p-6">
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-soft">
                    Interview completed
                  </p>
                  <h3 className="mt-2 text-2xl font-semibold text-ink">
                    Well done. You finished this session.
                  </h3>
                  <div className="mt-5">
                    {session.overall_score !== null && session.overall_score !== undefined ? (
                      <Score value={session.overall_score} />
                    ) : (
                      <p className="text-sm text-ink-soft">
                        Your final score is not available.
                      </p>
                    )}
                  </div>
                </div>
              ) : nextQuestion ? (
                <div className="mt-8">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-ink-soft">
                      Question {nextQuestion.index + 1} of {totalCount}
                    </span>
                    <div className="flex gap-2">
                      <span className="rounded-full bg-surface-muted px-3 py-1 text-xs capitalize text-ink-soft">
                        {nextQuestion.category}
                      </span>
                      <span className="rounded-full bg-surface-muted px-3 py-1 text-xs capitalize text-ink-soft">
                        {nextQuestion.difficulty}
                      </span>
                    </div>
                  </div>

                  <h3 className="mt-4 text-xl font-semibold leading-8 text-ink">
                    {nextQuestion.text}
                  </h3>

                  <form onSubmit={submitAnswer} className="mt-6">
                    <label htmlFor="answer" className="mb-2 block text-sm font-medium text-ink">
                      Your answer
                    </label>
                    <textarea
                      id="answer"
                      value={answer}
                      onChange={(event) => setAnswer(event.target.value)}
                      maxLength={2000}
                      rows={7}
                      required
                      placeholder="Write your answer here. Explain your reasoning and include examples where possible."
                      className="w-full resize-y rounded-xl border border-line bg-surface px-4 py-3 text-sm leading-7 text-ink outline-none transition placeholder:text-ink-soft/60 focus:border-ink"
                    />
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs text-ink-soft">
                        {answer.length}/2000 characters
                      </span>
                      <button
                        type="submit"
                        disabled={!AI_AVAILABLE || submitting || !answer.trim()}
                        className="inline-flex min-h-11 items-center justify-center rounded-xl bg-ink px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {submitting ? 'Evaluating answer…' : 'Submit answer'}
                      </button>
                    </div>
                  </form>
                </div>
              ) : (
                <p className="mt-8 text-sm text-ink-soft">
                  No unanswered questions remain. Reload this session to check its final status.
                </p>
              )}
            </section>
          )}

          {session?.answers?.length > 0 && (
            <section className="space-y-4">
              <h2 className="text-lg font-semibold text-ink">Your answer history</h2>
              {session.answers.map((item) => {
                const question = session.questions.find((q) => q.index === item.index)
                return (
                  <article
                    key={item.index}
                    className="rounded-2xl border border-line bg-surface p-5"
                  >
                    <p className="text-xs font-semibold uppercase tracking-wider text-ink-soft">
                      Question {item.index + 1}
                    </p>
                    <h3 className="mt-2 font-semibold leading-7 text-ink">
                      {question?.text || 'Interview question'}
                    </h3>
                    <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-ink-soft">
                      {item.answer}
                    </p>
                    <Evaluation evaluation={item.evaluation} />
                    {question?.hint && (
                      <div className="mt-4 rounded-xl bg-surface-muted p-4">
                        <p className="text-xs font-semibold uppercase tracking-wider text-ink-soft">
                          What a strong answer should cover
                        </p>
                        <p className="mt-2 text-sm leading-6 text-ink-soft">
                          {question.hint}
                        </p>
                      </div>
                    )}
                  </article>
                )
              })}
            </section>
          )}
        </main>

        <aside className="space-y-4">
          <section className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="font-semibold text-ink">Your sessions</h2>
            <p className="mt-1 text-sm text-ink-soft">
              Open saved sessions to review questions, answers, and results.
            </p>

            {sessionsLoading ? (
              <p className="mt-5 text-sm text-ink-soft">Loading sessions…</p>
            ) : sessionsError ? (
              <div className="mt-5">
                <p role="alert" className="text-sm text-red-800">
                  {sessionsError}
                </p>
                <button
                  type="button"
                  onClick={refreshSessions}
                  className="mt-3 rounded-lg border border-line px-3 py-2 text-sm font-medium text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  Try again
                </button>
              </div>
            ) : sessions.length > 0 ? (
              <div className="mt-5 space-y-3">
                {sessions.map((item) => (
                  <HistoryItem
                    key={item.id}
                    session={item}
                    active={session?.id === item.id}
                    onOpen={openSession}
                  />
                ))}
              </div>
            ) : (
              <p className="mt-5 rounded-xl bg-surface-muted p-4 text-sm text-ink-soft">
                No interview sessions have been saved yet. New AI-generated sessions are currently
                unavailable.
              </p>
            )}
          </section>

          <section className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="font-semibold text-ink">Practice tips</h2>
            <ul className="mt-3 space-y-3 text-sm leading-6 text-ink-soft">
              <li>Answer in your own words instead of memorising responses.</li>
              <li>Use examples from your coursework and projects.</li>
              <li>Explain your reasoning clearly and honestly.</li>
              <li>Review previously saved feedback before moving to your next session.</li>
            </ul>
          </section>
        </aside>
      </div>
    </div>
  )
}
