import Section, { SectionHeading } from '../Section'

const features = [
  {
    title: 'ATS score for your role',
    text: 'ATS (applicant tracking system) software scans resumes before a person reads them. Your score shows how well yours would hold up, and why.',
  },
  {
    title: 'Missing skills and keywords',
    text: 'See the skills and words employers look for in your target role, so you can add the ones you really have.',
  },
  {
    title: 'Rewrites that stay true',
    text: "We improve wording, structure and your summary. We never add experience, skills or marks you didn't give us.",
  },
  {
    title: 'Download as PDF',
    text: 'Get your improved resume in one clean, professional layout that screening software can read.',
  },
  {
    title: 'Interview questions and answers',
    text: 'Practice technical and HR questions for your role, with suggested answers to learn from.',
  },
  {
    title: 'Mock interview with feedback',
    text: 'Type your answers to practice questions and get feedback on each one.',
  },
]

export default function Features() {
  return (
    <Section id="features">
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16">
        <SectionHeading
          title="Everything you need before you apply"
          intro="For students and freshers writing a first resume, or fixing an old one."
        />
        <dl className="mt-12 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:mt-0">
          {features.map((feature) => (
            <div key={feature.title} className="border-t border-line pt-5">
              <dt className="font-display text-lg font-semibold">{feature.title}</dt>
              <dd className="mt-2 text-ink-soft">{feature.text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Section>
  )
}
