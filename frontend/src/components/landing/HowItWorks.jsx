import Section, { SectionHeading } from '../Section'

const steps = [
  {
    title: 'Upload your resume',
    text: 'Add a PDF or DOCX and tell us the job you want, for example Junior Java Developer or Data Entry Executive.',
  },
  {
    title: 'Get your score and fixes',
    text: 'See your ATS score, the skills your resume is missing for that role, and the sections that need work.',
  },
  {
    title: 'Improve it and practice',
    text: 'Get clearer wording for your bullets and summary, download the new resume as a PDF, then practice interview questions for the same role.',
  },
]

export default function HowItWorks() {
  return (
    <Section id="how-it-works" tone="white">
      <SectionHeading title="How it works" intro="Three steps, in this order." />
      <ol className="mt-12 grid gap-10 md:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.title} className="border-t border-line pt-6">
            <span
              aria-hidden="true"
              className="flex size-9 items-center justify-center rounded-lg bg-brand-soft font-display text-base font-semibold text-brand-strong"
            >
              {index + 1}
            </span>
            <h3 className="mt-4 text-xl">{step.title}</h3>
            <p className="mt-2 text-ink-soft">{step.text}</p>
          </li>
        ))}
      </ol>
    </Section>
  )
}
