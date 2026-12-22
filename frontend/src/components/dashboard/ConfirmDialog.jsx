import { useEffect, useId, useRef } from 'react'
import { motion } from 'motion/react'
import Button from '../Button'

// A modal confirmation built on the native <dialog>, which traps focus and handles Escape.
// The content is only rendered while open, so each opening starts fresh.
export default function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  busyLabel = 'Working…',
  busy = false,
  confirmDisabled = false,
  onConfirm,
  onCancel,
}) {
  const ref = useRef(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  function handleSubmit(event) {
    event.preventDefault()
    if (!busy && !confirmDisabled) onConfirm()
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault() // The parent decides, so a running request can't be dismissed.
        if (!busy) onCancel()
      }}
      onClick={(event) => {
        if (event.target === ref.current && !busy) onCancel() // A click on the backdrop.
      }}
      style={{ perspective: 1000 }}
      className="m-auto w-[calc(100%-2rem)] max-w-md overflow-visible rounded-none border border-bone/25 border-t-4 border-t-brand bg-surface p-0 text-ink backdrop:bg-black/75 backdrop:backdrop-blur-sm"
    >
      {open && (
        <motion.form
          onSubmit={handleSubmit}
          initial={{ opacity: 0, y: 28, rotateX: -14, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, rotateX: 0, scale: 1 }}
          transition={{ duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }}
          className="p-6 sm:p-8"
        >
          <h2 id={titleId} className="text-2xl">
            {title}
          </h2>
          <div className="mt-3 space-y-4 text-ink-soft">{children}</div>
          <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={onCancel} disabled={busy} autoFocus>
              Cancel
            </Button>
            <Button type="submit" variant="danger" disabled={busy || confirmDisabled}>
              {busy ? busyLabel : confirmLabel}
            </Button>
          </div>
        </motion.form>
      )}
    </dialog>
  )
}
