import TextLink from '../TextLink'

// A placeholder page. It says what is planned and is clear that nothing works yet.
export default function ComingSoon({ title, intro, listTitle, items, ordered = false }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-3xl sm:text-4xl">{title}</h1>
        <span className="rounded-full bg-brand-soft px-3 py-1 text-sm font-medium text-brand-strong">
          Not available yet
        </span>
      </div>
      <p className="mt-3 max-w-prose text-lg text-ink-soft">{intro}</p>

      <section className="mt-8 rounded-2xl border border-line bg-white p-6 sm:p-8">
        <h2 className="text-xl">{listTitle}</h2>
        {ordered ? (
          <ol className="mt-5 space-y-4">
            {items.map((item, index) => (
              <li key={item} className="flex gap-4">
                <span
                  aria-hidden="true"
                  className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft font-display text-sm font-semibold text-brand-strong"
                >
                  {index + 1}
                </span>
                <span className="pt-0.5">{item}</span>
              </li>
            ))}
          </ol>
        ) : (
          <ul className="mt-5 list-disc space-y-2 pl-5 marker:text-ink-soft">
            {items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        )}
      </section>

      <p className="mt-6 text-sm">
        <TextLink to="/dashboard">Back to overview</TextLink>
      </p>
    </>
  )
}
