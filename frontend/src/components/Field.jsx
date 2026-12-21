import { useId, useState } from 'react'

// A labelled input. Password fields get a Show/Hide button, which helps on phones.
// A rose line draws under the field while it has focus.
export default function Field({ label, hint, type = 'text', ...props }) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  const isPassword = type === 'password'

  return (
    <div>
      <label htmlFor={id} className="block font-mono text-xs tracking-[0.09em] text-ink-soft uppercase">
        {label}
      </label>
      <div className="relative mt-2 after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:origin-left after:scale-x-0 after:bg-rose after:transition-transform after:duration-300 after:ease-out focus-within:after:scale-x-100">
        <input
          id={id}
          type={isPassword && visible ? 'text' : type}
          aria-describedby={hint ? `${id}-hint` : undefined}
          className={`h-12 w-full rounded-none border border-line bg-paper px-3.5 text-base text-ink transition-colors duration-200 placeholder:text-ink-soft/60 hover:border-bone/40 focus-visible:border-rose focus-visible:outline-none aria-[invalid=true]:border-red-400 ${isPassword ? 'pr-20' : ''}`}
          {...props}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setVisible(!visible)}
            aria-pressed={visible}
            className="absolute inset-y-0 right-0 px-3.5 font-mono text-xs tracking-[0.09em] text-ink-soft uppercase hover:text-ink focus-visible:outline-2 focus-visible:outline-rose"
          >
            {visible ? 'Hide' : 'Show'}
          </button>
        )}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="mt-2 text-sm text-ink-soft">
          {hint}
        </p>
      )}
    </div>
  )
}
