export default function PageLoader({ label = 'Loading' }) {
  return (
    <div role="status" className="flex min-h-[50vh] items-center justify-center px-4 text-ink-soft">
      {label}…
    </div>
  )
}
