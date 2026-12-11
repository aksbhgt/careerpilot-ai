import Section, { SectionHeading } from '../Section'

const faqs = [
  {
    question: 'Is it free?',
    answer:
      "Yes, while we're in early access. There is a limit on how many resumes you can analyze.",
  },
  {
    question: 'Which files can I upload?',
    answer:
      'PDF or DOCX, up to 2\u00a0MB. If your PDF is a scan or a photo, we cannot read it yet. Export a text-based PDF from Word or Google Docs instead.',
  },
  {
    question: "Will it add skills or experience I don't have?",
    answer:
      'No. It rewords what you wrote. If something looks missing, it asks you, and you decide whether it is true before it goes in your resume.',
  },
  {
    question: 'What is an ATS score?',
    answer:
      'Many companies use applicant tracking systems (ATS) to scan resumes before a person reads them. The score shows how easy your resume is for that software to read and match to your role. It is a guide, not a promise that you will be shortlisted.',
  },
  {
    question: 'Can I delete my resume?',
    answer:
      'Yes. You can delete any resume, or your whole account, and everything we stored goes with it.',
  },
]

export default function Faq() {
  return (
    <Section id="faq" tone="white">
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16">
        <SectionHeading title="Common questions" />
        <div className="mt-10 lg:mt-0">
          {faqs.map((item) => (
            <details key={item.question} className="group border-b border-line first:border-t">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-md py-5 text-base font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand [&::-webkit-details-marker]:hidden">
                {item.question}
                <svg
                  viewBox="0 0 24 24"
                  className="size-5 shrink-0 text-ink-soft transition-transform duration-200 group-open:rotate-180"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </summary>
              <p className="pr-9 pb-5 text-ink-soft">{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </Section>
  )
}
