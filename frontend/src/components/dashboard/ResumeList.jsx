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

function Row({ item, onDelete, onAnalyze }) {
  const type = fileTypeLabel(item.file_type)
  const when = formatDateTime(item.created_at)
  const name = resumeDisplayName(item.original_filename, item.file_type)
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4 first:pt-0 last:pb-0">
      <span
        aria-hidden="true"
        className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-brand-soft font-display text-sm font-semibold text-rose"
      >
        {type}
      </span>
      <div className="min-w-0 flex-1">
        <p className="break-all font-medium">{name}</p>
        <p className="mt-0.5 text-sm text-ink-soft">
          Uploaded {when} · {pageLabel(item.page_count)}
        </p>
        <p className="mt-2">
          <span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-medium text-rose">
            {statusLabel(item.status)}
          </span>
        </p>
      </div>
      <Button variant="secondary" onClick={() => onAnalyze(item)}>Analyse</Button>
      <Button variant="secondary" aria-label={`Delete ${name} uploaded ${when}`} onClick={() => onDelete(item)}>
        Delete
      </Button>
    </li>
  )
}

export default function ResumeList({ state, onRetry, onDelete, onAnalyze }) {
  const { status, items, error } = state
  const count = items.length

  return (
    <section aria-labelledby="list-heading" aria-busy={status === 'loading'} className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
      <h2 id="list-heading" className="text-xl">
        Your resumes
      </h2>

      {status === 'loading' && (
        <div role="status" className="mt-5">
          <p className="text-ink-soft">Loading your resumes…</p>
          <div aria-hidden="true" className="mt-4 space-y-3">
            <div className="h-4 w-2/3 rounded bg-line" />
            <div className="h-4 w-full rounded bg-line" />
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
            <p className="mt-6 rounded-lg border border-dashed border-line px-4 py-8 text-center text-ink-soft">
              You haven't uploaded a resume yet. Choose a file above to get started.
            </p>
          ) : (
            <ul className="mt-6 divide-y divide-line">
              {items.map((item) => (
                <Row key={item.id} item={item} onDelete={onDelete} onAnalyze={onAnalyze} />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
