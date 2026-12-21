import { useEffect, useId, useRef } from 'react'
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
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/70"
    >
      {open && (
        <form onSubmit={handleSubmit} className="p-6 sm:p-8">
          <h2 id={titleId} className="text-xl">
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
        </form>
      )}
    </dialog>
  )
}
