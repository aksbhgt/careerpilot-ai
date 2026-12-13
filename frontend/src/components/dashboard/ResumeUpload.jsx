import { useId, useRef, useState } from 'react'
import { api } from '../../lib/api'
import { isSessionError } from '../../lib/apiErrors'
import {
  formatFileSize,
  RESUME_ACCEPT,
  uploadErrorMessage,
  validateResumeFile,
} from '../../lib/resumes'
import Alert from '../Alert'
import Button from '../Button'
import SessionExpiredNotice from './SessionExpiredNotice'

// The server may need a moment to read the file, and a sleeping free server needs up to a minute to wake.
const UPLOAD_TIMEOUT_MS = 90_000

export default function ResumeUpload({ onChanged }) {
  const inputId = useId()
  const hintId = useId()
  const inFlight = useRef(false)
  const [file, setFile] = useState(null)
  const [inputKey, setInputKey] = useState(0) // Changing it empties the file input.
  const [uploading, setUploading] = useState(false)
  const [problem, setProblem] = useState(null) // { text } or { error }
  const [success, setSuccess] = useState('')

  function handleChange(event) {
    const chosen = event.target.files?.[0] ?? null
    setProblem(null)
    setSuccess('')
    if (!chosen) {
      setFile(null)
      return
    }
    const message = validateResumeFile(chosen)
    if (message) {
      setFile(null)
      setProblem({ text: message })
      setInputKey((n) => n + 1)
      return
    }
    setFile(chosen)
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!file || inFlight.current) return // A second click while one is running does nothing.
    inFlight.current = true
    setUploading(true)
    setProblem(null)
    setSuccess('')
    const body = new FormData()
    body.append('file', file)
    try {
      await api.post('/api/resume/upload', body, { timeoutMs: UPLOAD_TIMEOUT_MS })
      setSuccess('Resume uploaded. We read its text and saved it.')
      setFile(null)
      setInputKey((n) => n + 1)
      onChanged()
    } catch (error) {
      setProblem({ error })
      if (error?.code === 'resume_limit_reached') onChanged() // Refresh so the count is right.
    } finally {
      inFlight.current = false
      setUploading(false)
    }
  }

  return (
    <section aria-labelledby="upload-heading" className="rounded-2xl border border-line bg-white p-6 sm:p-8">
      <h2 id="upload-heading" className="text-xl">
        Upload a resume
      </h2>
      <p id={hintId} className="mt-2 text-sm text-ink-soft">
        PDF or DOCX, up to 2 MB. We read the text and keep that, not the original file.
      </p>

      <form onSubmit={handleSubmit} className="mt-5">
        <label htmlFor={inputId} className="sr-only">
          Resume file
        </label>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            key={inputKey}
            id={inputId}
            type="file"
            accept={RESUME_ACCEPT}
            disabled={uploading}
            onChange={handleChange}
            aria-describedby={hintId}
            className="block min-w-0 flex-1 text-sm text-ink-soft file:mr-3 file:h-11 file:cursor-pointer file:rounded-lg file:border-0 file:bg-brand-soft file:px-4 file:text-sm file:font-medium file:text-brand-strong hover:file:bg-brand-soft/60 disabled:opacity-60"
          />
          <Button type="submit" disabled={!file || uploading}>
            {uploading ? 'Uploading…' : 'Upload resume'}
          </Button>
        </div>
        {file && !uploading && (
          <p className="mt-3 text-sm text-ink-soft">
            Ready to upload: <span className="font-medium text-ink">{file.name}</span> ({formatFileSize(file.size)})
          </p>
        )}
      </form>

      <div className="mt-4 space-y-3" aria-live="polite">
        {uploading && <p role="status" className="text-sm text-ink-soft">Uploading and reading your resume. This can take a few seconds.</p>}
        {success && <Alert tone="success">{success}</Alert>}
        {problem?.text && <Alert>{problem.text}</Alert>}
        {problem?.error &&
          (isSessionError(problem.error) ? (
            <SessionExpiredNotice />
          ) : (
            <Alert>{uploadErrorMessage(problem.error)}</Alert>
          ))}
      </div>
    </section>
  )
}
