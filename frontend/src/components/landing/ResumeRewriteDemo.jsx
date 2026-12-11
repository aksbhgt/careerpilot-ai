// A static example of the product's core promise: better wording, same facts,
// and a question instead of an invented number.
export default function ResumeRewriteDemo({ className = '', style }) {
  return (
    <figure
      style={style}
      className={`rounded-2xl border border-line bg-white p-5 shadow-[0_1px_2px_rgba(15,27,61,0.05),0_20px_40px_-20px_rgba(15,27,61,0.18)] sm:p-7 ${className}`}
    >
      <figcaption className="text-sm font-medium text-ink-soft">
        Example: one line from a project section
      </figcaption>

      <div className="mt-5">
        <p className="text-sm font-medium text-ink-soft">You wrote</p>
        <p className="mt-2 border-l-2 border-line pl-4 text-base text-ink-soft">
          Made a library management system in java and mysql. It was good and worked well.
        </p>
      </div>

      <div className="mt-5">
        <p className="text-sm font-medium text-brand-strong">Suggested rewrite</p>
        <p className="mt-2 rounded-lg border-l-2 border-brand bg-brand-soft px-4 py-3 text-base font-medium text-ink">
          Developed a library management system using Java and MySQL.
        </p>
      </div>

      <div className="mt-5 flex gap-3 rounded-lg border border-line bg-paper p-4 text-sm text-ink-soft">
        <svg
          viewBox="0 0 24 24"
          className="mt-0.5 size-5 shrink-0 text-brand"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5M12 8h.01" />
        </svg>
        <p>
          <span className="font-medium text-ink">Your input needed.</span> Add what it did, like how
          many books or members it handled. We won't guess numbers.
        </p>
      </div>
    </figure>
  )
}
