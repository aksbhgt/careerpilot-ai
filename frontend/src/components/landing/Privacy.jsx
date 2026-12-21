import Section, { SectionHeading } from '../Section'

const promises = [
  {
    title: 'Nothing is made up',
    text: "We reword what you've written. We never add skills, jobs or marks you haven't told us about. If something looks missing, we ask you.",
  },
  {
    title: 'We keep the text, not the file',
    text: 'Your uploaded file is read and not stored. We save only the text from it, so you can see your results again.',
  },
  {
    title: 'Delete whenever you like',
    text: 'Remove a single resume or your whole account. Deleting removes everything we stored.',
  },
  {
    title: 'Shared only to get your results',
    text: "When AI analysis is available, your resume text is processed to provide results. We don't sell your data or share it with employers.",
  },
]

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="mt-1 size-5 shrink-0 text-indigo-300"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  )
}

export default function Privacy() {
  return (
    <Section id="privacy">
      <div className="rounded-3xl bg-brand px-6 py-12 text-white sm:px-12 sm:py-16 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:gap-16">
        <SectionHeading
          title="Your resume stays yours"
          intro="A resume is personal. Here is exactly what we do with it."
          introClassName="text-white/75"
        />
        <ul className="mt-10 space-y-7 lg:mt-0">
          {promises.map((promise) => (
            <li key={promise.title} className="flex gap-4">
              <CheckIcon />
              <div>
                <h3 className="text-lg">{promise.title}</h3>
                <p className="mt-1 text-white/75">{promise.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  )
}
