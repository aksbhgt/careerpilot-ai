import Button from '../Button'
import Container from '../Container'
import ResumeRewriteDemo from './ResumeRewriteDemo'

export default function Hero() {
  return (
    <section>
      <Container className="grid gap-12 py-16 sm:py-20 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center lg:gap-16 lg:py-28">
        <div className="animate-rise">
          <h1 className="text-4xl leading-[1.05] sm:text-5xl lg:text-6xl">
            Get your resume ready for your first job
          </h1>
          <p className="mt-5 max-w-xl text-lg text-ink-soft">
            Upload your resume, choose the role you want, and get a score, clear fixes and interview
            practice. Built for students and freshers in India. Every line stays true to what you've
            actually done.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button to="/signup" size="lg">
              Analyze my resume
            </Button>
            <Button href="#how-it-works" variant="secondary" size="lg">
              See how it works
            </Button>
          </div>
          <p className="mt-4 text-sm text-ink-soft">
            Free while we're in early access. PDF or DOCX, up to 2&nbsp;MB.
          </p>
        </div>

        <ResumeRewriteDemo className="animate-rise" style={{ animationDelay: '120ms' }} />
      </Container>
    </section>
  )
}
