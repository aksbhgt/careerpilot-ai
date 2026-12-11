import Button from '../Button'
import Section from '../Section'

export default function FinalCta() {
  return (
    <Section tone="soft">
      <div className="max-w-2xl">
        <h2 className="text-3xl sm:text-4xl">See where your resume stands</h2>
        <p className="mt-4 text-lg text-ink-soft">
          Upload it, choose a role, and see your score and fixes.
        </p>
        <div className="mt-8">
          <Button to="/signup" size="lg">
            Analyze my resume
          </Button>
        </div>
        <p className="mt-4 text-sm text-ink-soft">Free while we're in early access. No card needed.</p>
      </div>
    </Section>
  )
}
