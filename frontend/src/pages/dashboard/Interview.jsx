import { useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import Alert from '../../components/Alert'
import Button from '../../components/Button'
import Field from '../../components/Field'
import Rise from '../../components/fx/Rise'
import ScoreBadge from '../../components/fx/ScoreBadge'
import SplitWords from '../../components/fx/SplitWords'
import Tilt from '../../components/fx/Tilt'
import Typewriter from '../../components/fx/Typewriter'
import Working from '../../components/fx/Working'
import { api } from '../../lib/api'
import { celebrate } from '../../lib/confetti'

const ease = [0.2, 0.8, 0.2, 1]

const initialForm = {
  role: '',
  level: 'fresher',
  focus: 'mixed',
  count: 8,
}

const labelClass = 'mb-2 block font-mono text-xs tracking-[0.09em] text-ink-soft uppercase'
const eyebrow = 'font-mono text-xs tracking-[0.09em] text-ink-soft uppercase'
const chip = 'border border-bone/25 px-2.5 py-1 font-mono text-[11px] tracking-[0.09em] text-ink-soft uppercase'
const selectClass =
  'h-12 w-full appearance-none rounded-none border border-line bg-paper px-3.5 pr-10 text-base text-ink transition-colors hover:border-bone/40 focus-visible:border-rose focus-visible:outline-none'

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

function SelectBox({ children, ...props }) {
  return (
    <div className="relative">
      <select {...props} className={`${selectClass} ${props.className || ''}`}>
        {children}
      </select>
      <svg
        viewBox="0 0 24 24"
        className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-ink-soft"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden="true"
      >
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

  return (
    <section className="mt-6 border border-bone/25 border-t-2 border-t-brand bg-surface-raised p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className={eyebrow}>AI feedback</p>
          <h3 className="mt-1 text-xl">Your evaluation</h3>
        </div>
        <Score value={evaluation.score} />
      </div>

      {evaluation.strengths?.length > 0 && (
        <div className="mt-6">
          <h4 className="font-semibold text-ink">What you did well</h4>
          <ul className="mt-2 space-y-2">
            {evaluation.strengths.map((item, index) => (
              <Rise as="li" key={index} delay={index * 0.08} y={12} className="flex gap-2 text-sm text-ink-soft">
                <span className="text-emerald-400">✓</span>
                {item}
              </Rise>
            ))}
          </ul>
        </div>
      )}

      {evaluation.gaps?.length > 0 && (
        <div className="mt-5">
          <h4 className="font-semibold text-ink">Areas to improve</h4>
          <ul className="mt-2 space-y-2">
            {evaluation.gaps.map((item, index) => (
              <Rise as="li" key={index} delay={index * 0.08} y={12} className="flex gap-2 text-sm text-ink-soft">
                <span className="text-amber-400">•</span>
                {item}
              </Rise>
            ))}
          </ul>
        </div>
      )}

      <Rise className="mt-5 border-l-2 border-rose bg-maroon/30 p-4">
        <h4 className="font-semibold text-ink">Improved answer</h4>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-ink-soft">
          {evaluation.improved_answer}
        </p>
      </Rise>

      {evaluation.honesty_note && (
        <p className="mt-4 text-sm text-amber-300">
          Note: {evaluation.honesty_note}
        </p>
      )}
    </section>
  )
}

function HistoryItem({ session, onOpen, active, index }) {
  return (
    <motion.button
      type="button"
      onClick={() => onOpen(session.id)}
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.5, delay: 0.1 + index * 0.06, ease }}
      whileHover={{ x: 3 }}
      className={`relative block w-full border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose ${
        active
          ? 'border-rose bg-maroon/40'
          : 'border-line bg-surface hover:border-bone/40'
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
          className={`shrink-0 border px-2 py-1 font-mono text-[11px] tracking-[0.09em] uppercase ${
            session.status === 'completed'
              ? 'border-emerald-400/40 text-emerald-300'
              : 'border-amber-400/40 text-amber-300'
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
    </motion.button>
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
    if (!session || !nextQuestion || !answer.trim()) return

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

      // Celebrate a finished session or a strong answer.
      const latest = (updated.answers || []).find((item) => item.index === nextQuestion.index)
      if (updated.status === 'completed' || latest?.evaluation?.score >= 8) celebrate()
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
        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease }}
          className={eyebrow}
        >
          Career preparation
        </motion.p>
        <SplitWords as="h1" text="Interview prep" className="mt-2 text-4xl sm:text-6xl" />
        <motion.p
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.25, ease }}
          className="mt-3 max-w-2xl text-base leading-7 text-ink-soft"
        >
          Practise role-specific interview questions and receive AI-powered feedback on your answers.
        </motion.p>
      </header>

      {error && <Alert>{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <AnimatePresence mode="wait">
            {!session && (
              <motion.section
                key="new"
                initial={{ opacity: 0, y: 30, rotateX: 8 }}
                animate={{ opacity: 1, y: 0, rotateX: 0 }}
                exit={{ opacity: 0, y: -20, transition: { duration: 0.2 } }}
                transition={{ duration: 0.7, ease }}
                style={{ transformOrigin: '50% 0%' }}
                className="border border-bone/25 border-t-4 border-t-brand bg-surface p-5 sm:p-7"
              >
                <div>
                  <p className={eyebrow}>New practice session</p>
                  <h2 className="mt-2 text-2xl">Prepare for your target role</h2>
                  <p className="mt-2 text-sm text-ink-soft">
                    Generate a tailored interview with questions based on your target role and experience level.
                  </p>
                </div>

                <form onSubmit={createSession} className="auth-stagger-form mt-6 space-y-5">
                  <Field
                    label="Target job role"
                    name="role"
                    value={form.role}
                    onChange={updateForm}
                    minLength={2}
                    maxLength={100}
                    required
                    placeholder="e.g. Python Developer"
                  />

                  <div className="grid gap-5 sm:grid-cols-2">
                    <div>
                      <label htmlFor="level" className={labelClass}>
                        Experience level
                      </label>
                      <SelectBox id="level" name="level" value={form.level} onChange={updateForm}>
                        <option value="intern">Intern</option>
                        <option value="fresher">Fresher</option>
                        <option value="junior">Junior</option>
                      </SelectBox>
                    </div>

                    <div>
                      <label htmlFor="focus" className={labelClass}>
                        Interview focus
                      </label>
                      <SelectBox id="focus" name="focus" value={form.focus} onChange={updateForm}>
                        <option value="mixed">Technical + HR</option>
                        <option value="technical">Technical</option>
                        <option value="hr">HR</option>
                      </SelectBox>
                    </div>
                  </div>

                  <div className="sm:max-w-xs">
                    <label htmlFor="count" className={labelClass}>
                      Number of questions
                    </label>
                    <SelectBox id="count" name="count" value={form.count} onChange={updateForm}>
                      {[5, 6, 7, 8, 9, 10].map((count) => (
                        <option key={count} value={count}>{count} questions</option>
                      ))}
                    </SelectBox>
                  </div>

                  <Button type="submit" size="lg" disabled={creating || !form.role.trim()}>
                    {creating ? 'Generating questions…' : 'Start interview'}
                  </Button>
                  {creating && <Working />}
                </form>
              </motion.section>
            )}
          </AnimatePresence>

          {session && (
            <motion.section
              initial={{ opacity: 0, y: 30, rotateX: 8 }}
              animate={{ opacity: 1, y: 0, rotateX: 0 }}
              transition={{ duration: 0.7, ease }}
              style={{ transformOrigin: '50% 0%' }}
              className="border border-bone/25 border-t-4 border-t-brand bg-surface p-5 sm:p-7"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className={eyebrow}>Interview session</p>
                  <h2 className="mt-1 text-2xl">{session.role}</h2>
                  <p className="mt-1 text-sm capitalize text-ink-soft">
                    {session.level} · {session.focus}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSession(null)
                    setAnswer('')
                    setError('')
                    setNotice('')
                  }}
                >
                  New session
                </Button>
              </div>

              <div className="mt-6">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-ink">Your progress</span>
                  <span className="text-ink-soft">
                    {completedCount} of {totalCount} answered
                  </span>
                </div>
                <div
                  className="mt-3 flex gap-1.5"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={totalCount}
                  aria-valuenow={completedCount}
                  aria-label="Interview progress"
                >
                  {Array.from({ length: totalCount }).map((_, i) => (
                    <span key={i} className="relative h-2.5 flex-1 overflow-hidden bg-line">
                      <motion.span
                        className="absolute inset-0 origin-left bg-rose"
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: i < completedCount ? 1 : 0 }}
                        transition={{ duration: 0.5, delay: i * 0.05, ease }}
                      />
                    </span>
                  ))}
                </div>
              </div>

              {loading ? (
                <div>
                  <p className="mt-8 text-sm text-ink-soft">Loading session…</p>
                  <div aria-hidden="true" className="mt-4 space-y-3">
                    <div className="h-4 w-2/3 animate-pulse bg-line" />
                    <div className="h-4 w-full animate-pulse bg-line" />
                  </div>
                </div>
              ) : isCompleted ? (
                <Tilt max={4} className="mt-8">
                  <motion.div
                    initial={{ opacity: 0, scale: 0.94, rotateX: 10 }}
                    animate={{ opacity: 1, scale: 1, rotateX: 0 }}
                    transition={{ duration: 0.8, ease }}
                    className="bg-bone p-6 text-[#14100f] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.8)] sm:p-8"
                  >
                    <p className="font-mono text-xs tracking-[0.09em] text-black/60 uppercase">
                      Interview completed
                    </p>
                    <h3 className="mt-2 text-3xl text-black">
                      Well done. You finished this session.
                    </h3>
                    <div className="mt-5 text-black [&_p]:!text-black/70 [&_p:first-child]:!text-black">
                      {session.overall_score !== null && session.overall_score !== undefined ? (
                        <Score value={session.overall_score} />
                      ) : (
                        <p className="text-sm text-black/70">
                          Your final score is not available.
                        </p>
                      )}
                    </div>
                  </motion.div>
                </Tilt>
              ) : nextQuestion ? (
                <div className="mt-8" style={{ perspective: 1200 }}>
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={nextQuestion.index}
                      initial={{ opacity: 0, rotateY: -70, x: 30 }}
                      animate={{ opacity: 1, rotateY: 0, x: 0 }}
                      exit={{ opacity: 0, rotateY: 70, x: -30, transition: { duration: 0.25 } }}
                      transition={{ duration: 0.6, ease }}
                      style={{ transformOrigin: '0% 50%' }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className={eyebrow}>
                          Question {nextQuestion.index + 1} of {totalCount}
                        </span>
                        <div className="flex gap-2">
                          <span className={`${chip} capitalize`}>{nextQuestion.category}</span>
                          <span className={`${chip} capitalize`}>{nextQuestion.difficulty}</span>
                        </div>
                      </div>

                      <h3 className="mt-4 text-2xl leading-9 sm:text-3xl sm:leading-10">
                        <Typewriter text={nextQuestion.text} />
                      </h3>

                      <form onSubmit={submitAnswer} className="mt-6">
                        <label htmlFor="answer" className={labelClass}>
                          Your answer
                        </label>
                        <div className="relative after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:origin-left after:scale-x-0 after:bg-rose after:transition-transform after:duration-300 focus-within:after:scale-x-100">
                          <textarea
                            id="answer"
                            value={answer}
                            onChange={(event) => setAnswer(event.target.value)}
                            maxLength={2000}
                            rows={7}
                            required
                            placeholder="Write your answer here. Explain your reasoning and include examples where possible."
                            className="w-full resize-y rounded-none border border-line bg-paper px-4 py-3 text-base leading-7 text-ink transition-colors placeholder:text-ink-soft/60 hover:border-bone/40 focus-visible:border-rose focus-visible:outline-none"
                          />
                        </div>
                        <div className="mt-2 h-0.5 w-full bg-line" aria-hidden="true">
                          <div
                            className={`h-full transition-all duration-300 ${answer.length > 1800 ? 'bg-amber-400' : 'bg-rose'}`}
                            style={{ width: `${(answer.length / 2000) * 100}%` }}
                          />
                        </div>
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                          <span className="text-xs text-ink-soft">
                            {answer.length}/2000 characters
                          </span>
                          <Button type="submit" disabled={submitting || !answer.trim()}>
                            {submitting ? 'Evaluating answer…' : 'Submit answer'}
                          </Button>
                        </div>
                        {submitting && <Working />}
                      </form>
                    </motion.div>
                  </AnimatePresence>
                </div>
              ) : (
                <p className="mt-8 text-sm text-ink-soft">
                  No unanswered questions remain. Reload this session to check its final status.
                </p>
              )}
            </motion.section>
          )}

          {session?.answers?.length > 0 && (
            <section className="space-y-4">
              <h2 className="text-2xl">Your answer history</h2>
              {session.answers.map((item) => {
                const question = session.questions.find((q) => q.index === item.index)
                return (
                  <Rise as="article" key={item.index} className="border border-line bg-surface p-5">
                    <p className={eyebrow}>Question {item.index + 1}</p>
                    <h3 className="mt-2 text-xl leading-7">
                      {question?.text || 'Interview question'}
                    </h3>
                    <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-ink-soft">
                      {item.answer}
                    </p>
                    <Evaluation evaluation={item.evaluation} />
                    {question?.hint && (
                      <div className="mt-4 border border-line bg-surface-raised p-4">
                        <p className={eyebrow}>What a strong answer should cover</p>
                        <p className="mt-2 text-sm leading-6 text-ink-soft">
                          {question.hint}
                        </p>
                      </div>
                    )}
                  </Rise>
                )
              })}
            </section>
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <section className="border border-line bg-surface p-5">
            <h2 className="text-xl">Your sessions</h2>
            <p className="mt-1 text-sm text-ink-soft">
              Open saved sessions to review questions, answers, and results.
            </p>

            {sessionsLoading ? (
              <div>
                <p className="mt-5 text-sm text-ink-soft">Loading sessions…</p>
                <div aria-hidden="true" className="mt-3 space-y-3">
                  <div className="h-14 animate-pulse bg-line" />
                  <div className="h-14 animate-pulse bg-line" />
                </div>
              </div>
            ) : sessionsError ? (
              <div className="mt-5">
                <p role="alert" className="text-sm text-red-300">
                  {sessionsError}
                </p>
                <Button variant="secondary" className="mt-3" onClick={refreshSessions}>
                  Try again
                </Button>
              </div>
            ) : sessions.length > 0 ? (
              <div className="mt-5 space-y-3">
                {sessions.map((item, i) => (
                  <HistoryItem
                    key={item.id}
                    session={item}
                    index={i}
                    active={session?.id === item.id}
                    onOpen={openSession}
                  />
                ))}
              </div>
            ) : (
              <p className="mt-5 border border-dashed border-line p-4 text-sm text-ink-soft">
                No interview sessions have been saved yet. Create your first practice session to get started.
              </p>
            )}
          </section>

          <section className="border border-line bg-surface p-5">
            <h2 className="text-xl">Practice tips</h2>
            <ul className="mt-3 space-y-3 text-sm leading-6 text-ink-soft">
              {[
                'Answer in your own words instead of memorising responses.',
                'Use examples from your coursework and projects.',
                'Explain your reasoning clearly and honestly.',
                'Review previously saved feedback before moving to your next session.',
              ].map((tip, i) => (
                <Rise as="li" key={tip} delay={i * 0.08} y={12} className="flex gap-3">
                  <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 bg-rose" />
                  <span>{tip}</span>
                </Rise>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  )
}
