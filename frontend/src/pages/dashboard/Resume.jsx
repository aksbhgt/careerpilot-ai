import { useRef, useState } from 'react'
import Alert from '../../components/Alert'
import ConfirmDialog from '../../components/dashboard/ConfirmDialog'
import ResumeList from '../../components/dashboard/ResumeList'
import ResumeAnalysis from '../../components/dashboard/ResumeAnalysis'
import ResumeUpload from '../../components/dashboard/ResumeUpload'
import SessionExpiredNotice from '../../components/dashboard/SessionExpiredNotice'
import { useResumes } from '../../hooks/useResumes'
import { api, errorMessage } from '../../lib/api'
import { isSessionError } from '../../lib/apiErrors'
import { fileTypeLabel, formatDateTime } from '../../lib/resumes'

export default function Resume() {
  const resumes = useResumes()
  const inFlight = useRef(false)
  const [target, setTarget] = useState(null) // The resume the person is being asked about.
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState(null)
  const [notice, setNotice] = useState('')
  const [activeResume, setActiveResume] = useState(null)

  function askToDelete(item) {
    setNotice('')
    setDeleteError(null)
    setTarget(item)
  }

  function closeDialog() {
    if (!deleting) setTarget(null)
  }

  async function confirmDelete() {
    if (!target || inFlight.current) return // Ignores a second click while the first is running.
    inFlight.current = true
    setDeleting(true)
    setDeleteError(null)
    try {
      await api.delete(`/api/resume/${target.id}`)
      setNotice('Resume deleted.')
      setTarget(null)
      resumes.reload()
    } catch (error) {
      if (error?.status === 404) {
        // Already gone, for example deleted in another tab. Same end result, so just refresh.
        setNotice('That resume was already deleted.')
        setTarget(null)
        resumes.reload()
      } else {
        setDeleteError(error)
      }
    } finally {
      inFlight.current = false
      setDeleting(false)
    }
  }

  return (
    <>
      <h1 className="text-3xl sm:text-4xl">Resume</h1>
      <p className="mt-3 max-w-prose text-lg text-ink-soft">
        Upload your resume, analyse it for a target role, and manage your saved reports.
      </p>

      <div className="mt-8 space-y-6">
        <ResumeUpload onChanged={resumes.reload} />
        {notice && <Alert tone="success">{notice}</Alert>}
        {activeResume && (
          <ResumeAnalysis
            key={activeResume.id}
            resume={activeResume}
            onClose={() => setActiveResume(null)}
          />
        )}
        <ResumeList
          state={resumes}
          onRetry={resumes.retry}
          onDelete={askToDelete}
          onAnalyze={setActiveResume}
        />
      </div>

      <ConfirmDialog
        open={target !== null}
        title="Delete this resume?"
        confirmLabel="Delete resume"
        busyLabel="Deleting…"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={closeDialog}
      >
        {target && (
          <p>
            {fileTypeLabel(target.file_type)} resume uploaded {formatDateTime(target.created_at)}. Its saved text will be
            deleted permanently. This can't be undone.
          </p>
        )}
        {deleteError &&
          (isSessionError(deleteError) ? <SessionExpiredNotice /> : <Alert>{errorMessage(deleteError)}</Alert>)}
      </ConfirmDialog>
    </>
  )
}
