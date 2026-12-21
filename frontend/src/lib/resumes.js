import { ApiError, errorMessage } from './api'
import { fileTypeLabel, resumeDisplayName } from './resumeDisplayName'

export { fileTypeLabel, resumeDisplayName }

// The server checks all of this again. These checks only save a wasted upload.
export const MAX_RESUME_BYTES = 2 * 1024 * 1024
export const FREE_PLAN_RESUME_LIMIT = 5
export const RESUME_ACCEPT =
  '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document'

export function validateResumeFile(file) {
  const name = file.name.toLowerCase()
  if (name.endsWith('.doc')) return "Old .doc files aren't supported. Save the file as DOCX or PDF."
  if (!name.endsWith('.pdf') && !name.endsWith('.docx')) return 'Choose a PDF or DOCX file.'
  if (file.size === 0) return 'That file is empty.'
  if (file.size > MAX_RESUME_BYTES) {
    return `That file is ${formatFileSize(file.size)}. The limit is ${MAX_RESUME_BYTES / (1024 * 1024)} MB.`
  }
  return null
}

export function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' })

export function formatDateTime(iso) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? 'Unknown date' : dateTime.format(date)
}

const STATUS_LABELS = { extracted: 'Text extracted' }
export function statusLabel(status) {
  if (STATUS_LABELS[status]) return STATUS_LABELS[status]
  const text = String(status ?? 'unknown').replace(/_/g, ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export const pageLabel = (pages) => (pages == null ? 'Pages not counted' : pages === 1 ? '1 page' : `${pages} pages`)

export const LIMIT_MESSAGE = "You've reached your resume limit. Delete a resume below to make room."

// Our backend sends a clear message for each rejection, so show it. A proxy or host error page
// has no JSON body (code "unknown_error"), so fall back to a message based on the status.
export function uploadErrorMessage(error) {
  if (!(error instanceof ApiError)) return errorMessage(error)
  if (error.code === 'resume_limit_reached') return LIMIT_MESSAGE
  if (error.code === 'unknown_error') {
    if (error.status === 413) return 'That file is too large. The limit is 2 MB.'
    if (error.status === 415) return 'Upload a PDF or DOCX file.'
    if (error.status === 422) return "We couldn't read this file. Save it again and retry."
    if (error.status === 503) return 'The service is temporarily unavailable. Please try again shortly.'
  }
  return error.message
}
