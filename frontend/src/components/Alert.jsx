const tones = {
  error: 'border-red-400/30 bg-red-500/10 text-red-300',
  success: 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200',
}

export default function Alert({ tone = 'error', children }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-lg border px-4 py-3 text-sm ${tones[tone]}`}
    >
      {children}
    </div>
  )
}
