import { useRef, useState } from 'react'
import { motion } from 'motion/react'
import Alert from '../../components/Alert'
import ConfirmDialog from '../../components/dashboard/ConfirmDialog'
import ResumeList from '../../components/dashboard/ResumeList'
import ResumeAnalysis from '../../components/dashboard/ResumeAnalysis'
import ResumeUpload from '../../components/dashboard/ResumeUpload'
import SessionExpiredNotice from '../../components/dashboard/SessionExpiredNotice'
import SplitWords from '../../components/fx/SplitWords'
import { useResumes } from '../../hooks/useResumes'
import { api, errorMessage } from '../../lib/api'
import { isSessionError } from '../../lib/apiErrors'
import { formatDateTime, resumeDisplayName } from '../../lib/resumes'
import { runResumeDeleteOnce } from '../../lib/resumeDelete'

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
    if (!target) return
    const deletion = runResumeDeleteOnce(inFlight, () => api.delete(`/api/resume/${target.id}`))
    if (!deletion) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await deletion
      setNotice('Resume deleted.')
      setTarget(null)
      resumes.reload()
    } catch (error) {
      if (error?.status === 404) {
        resumes.reload()
      }
      setDeleteError(error)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <SplitWords as="h1" text="Resume" className="text-4xl sm:text-6xl" />
      <motion.p
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, delay: 0.25, ease: [0.2, 0.8, 0.2, 1] }}
        className="mt-3 max-w-prose text-lg text-ink-soft"
      >
        Upload your resume, analyse it for a target role, and manage your saved reports.
      </motion.p>

      <div className="mt-8 space-y-6" style={{ perspective: 1400 }}>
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
            {resumeDisplayName(target.original_filename, target.file_type)} uploaded {formatDateTime(target.created_at)}. Its saved text will be
            deleted permanently. This can't be undone.
          </p>
        )}
        {deleteError &&
          (isSessionError(deleteError) ? <SessionExpiredNotice /> : <Alert>{errorMessage(deleteError)}</Alert>)}
      </ConfirmDialog>
    </>
  )
}
