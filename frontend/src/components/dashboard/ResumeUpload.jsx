import { useId, useRef, useState } from 'react'
import { motion } from 'motion/react'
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
import Working from '../fx/Working'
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
  const [dragging, setDragging] = useState(false)

  function choose(chosen) {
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

  function handleChange(event) {
    choose(event.target.files?.[0] ?? null)
  }

  function handleDrop(event) {
    event.preventDefault()
    setDragging(false)
    if (uploading) return
    choose(event.dataTransfer.files?.[0] ?? null)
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
    <section aria-labelledby="upload-heading" className="relative border border-line border-t-2 border-t-maroon bg-surface p-6 sm:p-8">
      <h2 id="upload-heading" className="text-2xl">
        Upload a resume
      </h2>
      <p id={hintId} className="mt-2 text-sm text-ink-soft">
        PDF or DOCX, up to 2 MB. We read the text and keep that, not the original file.
      </p>

      <form onSubmit={handleSubmit} className="mt-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
          <input
            key={inputKey}
            id={inputId}
            type="file"
            accept={RESUME_ACCEPT}
            disabled={uploading}
            onChange={handleChange}
            aria-describedby={hintId}
            className="peer sr-only"
          />
          <label
            htmlFor={inputId}
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`group relative flex min-h-24 min-w-0 flex-1 cursor-pointer items-center gap-4 overflow-hidden border border-dashed px-5 py-4 transition-colors duration-200 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-rose peer-disabled:opacity-60 ${dragging ? 'border-rose bg-maroon/40' : 'border-bone/30 bg-paper hover:border-rose'}`}
          >
            <motion.span
              aria-hidden="true"
              animate={dragging ? { y: -6, scale: 1.12 } : { y: [0, -5, 0] }}
              transition={dragging ? { duration: 0.2 } : { duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
              className="flex size-12 shrink-0 items-center justify-center bg-brand text-bone"
            >
              <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square">
                <path d="M12 16V4M6 10l6-6 6 6M4 20h16" />
              </svg>
            </motion.span>
            <span className="min-w-0 font-mono text-xs tracking-[0.09em] text-ink uppercase">
              {file ? <span className="break-all">{file.name}</span> : 'Choose file'}
            </span>
          </label>
          <Button type="submit" size="lg" disabled={!file || uploading}>
            {uploading ? 'Uploading…' : 'Upload resume'}
          </Button>
        </div>
        {file && !uploading && (
          <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-3 text-sm text-ink-soft">
            Ready to upload: <span className="font-medium text-ink">{file.name}</span> ({formatFileSize(file.size)})
          </motion.p>
        )}
      </form>

      <div className="mt-4 space-y-3" aria-live="polite">
        {uploading && (
          <div>
            <p role="status" className="text-sm text-ink-soft">Uploading and reading your resume. This can take a few seconds.</p>
            <Working />
          </div>
        )}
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
