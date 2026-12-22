import { AnimatePresence, motion } from 'motion/react'
import { errorMessage } from '../../lib/api'
import { isSessionError } from '../../lib/apiErrors'
import {
  fileTypeLabel,
  formatDateTime,
  FREE_PLAN_RESUME_LIMIT,
  pageLabel,
  resumeDisplayName,
  statusLabel,
} from '../../lib/resumes'
import Alert from '../Alert'
import Button from '../Button'
import SessionExpiredNotice from './SessionExpiredNotice'

function Row({ item, index, onDelete, onAnalyze }) {
  const type = fileTypeLabel(item.file_type)
  const when = formatDateTime(item.created_at)
  const name = resumeDisplayName(item.original_filename, item.file_type)
  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, x: -24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 40, transition: { duration: 0.25 } }}
      transition={{ duration: 0.5, delay: index * 0.07, ease: [0.2, 0.8, 0.2, 1] }}
      className="group relative flex flex-wrap items-center gap-x-4 gap-y-3 px-3 py-4 transition-colors duration-200 before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:origin-top before:scale-y-0 before:bg-rose before:transition-transform before:duration-300 hover:bg-white/[0.03] hover:before:scale-y-100"
    >
      <span
        aria-hidden="true"
        className="flex size-12 shrink-0 items-center justify-center bg-maroon font-mono text-xs tracking-[0.09em] text-bone transition-transform duration-300 group-hover:-rotate-3 group-hover:scale-105"
      >
        {type}
      </span>
      <div className="min-w-0 flex-1">
        <p className="break-all font-medium">{name}</p>
        <p className="mt-0.5 text-sm text-ink-soft">
          Uploaded {when} · {pageLabel(item.page_count)}
        </p>
        <p className="mt-2">
          <span className="border border-rose/40 px-2 py-1 font-mono text-[11px] tracking-[0.09em] text-rose uppercase">
            {statusLabel(item.status)}
          </span>
        </p>
      </div>
      <Button variant="secondary" onClick={() => onAnalyze(item)}>Analyse</Button>
      <Button variant="secondary" aria-label={`Delete ${name} uploaded ${when}`} onClick={() => onDelete(item)}>
        Delete
      </Button>
    </motion.li>
  )
}

export default function ResumeList({ state, onRetry, onDelete, onAnalyze }) {
  const { status, items, error } = state
  const count = items.length

  return (
    <section aria-labelledby="list-heading" aria-busy={status === 'loading'} className="border border-line bg-surface p-6 sm:p-8">
      <h2 id="list-heading" className="text-2xl">
        Your resumes
      </h2>

      {status === 'loading' && (
        <div role="status" className="mt-5">
          <p className="text-ink-soft">Loading your resumes…</p>
          <div aria-hidden="true" className="mt-4 space-y-3">
            <div className="h-4 w-2/3 animate-pulse bg-line" />
            <div className="h-4 w-full animate-pulse bg-line" />
          </div>
        </div>
      )}

      {status === 'error' && (
        <div className="mt-5">
          {isSessionError(error) ? (
            <SessionExpiredNotice />
          ) : (
            <>
              <Alert>{errorMessage(error)}</Alert>
              <Button variant="secondary" className="mt-4" onClick={onRetry}>
                Try again
              </Button>
            </>
          )}
        </div>
      )}

      {status === 'ready' && (
        <>
          <p className="mt-2 text-sm text-ink-soft">
            {count === 0 ? 'No saved resumes.' : `${count} saved ${count === 1 ? 'resume' : 'resumes'}.`} Each account
            can store a limited number of resumes (up to {FREE_PLAN_RESUME_LIMIT} on the free plan).
          </p>
          {count === 0 ? (
            <p className="mt-6 border border-dashed border-line px-4 py-8 text-center text-ink-soft">
              You haven't uploaded a resume yet. Choose a file above to get started.
            </p>
          ) : (
            <ul className="mt-6 divide-y divide-line">
              <AnimatePresence initial>
                {items.map((item, i) => (
                  <Row key={item.id} item={item} index={i} onDelete={onDelete} onAnalyze={onAnalyze} />
                ))}
              </AnimatePresence>
            </ul>
          )}
        </>
      )}
    </section>
  )
}
