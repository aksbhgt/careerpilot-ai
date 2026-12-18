import { Link } from 'react-router-dom'
import LegalPage, { LegalSection } from '../components/LegalPage'

export default function TermsOfService() {
  return (
    <LegalPage
      title="Terms of Service"
      introduction="These terms govern your use of CareerPilot AI, operated by Akash Bhagat as an individual."
    >
      <LegalSection title="Eligibility">
        <p>
          You must be at least 18 years old to create an account or use the service. By signing up,
          you confirm this through a self-declaration. We do not request your date of birth or
          identity documents.
        </p>
      </LegalSection>

      <LegalSection title="Your account">
        <p>
          Provide accurate account information, keep your sign-in credentials secure, and promptly
          tell us if you believe someone has accessed your account without permission. You are
          responsible for activity carried out through your account, subject to applicable law.
        </p>
      </LegalSection>

      <LegalSection title="Acceptable use">
        <p>
          Use the service lawfully and do not disrupt it, attempt unauthorized access, bypass
          security or usage controls, introduce malicious code, infringe another person&apos;s
          rights, or use the service to harass, deceive, or harm others. Do not upload content you
          are not authorized to submit.
        </p>
      </LegalSection>

      <LegalSection title="Your content">
        <p>
          You remain responsible for the resumes, profile information, interview answers, and other
          material you submit, including having the rights and permissions needed to submit it. You
          retain the rights you have in that content. You give the operator a limited permission to
          host, process, and transmit it as needed to provide and secure the service, including
          sending relevant text to Google Gemini when you request an AI feature.
        </p>
      </LegalSection>

      <LegalSection title="AI limitations">
        <p>
          AI-generated analysis, interview questions, evaluations, and resume suggestions can be
          inaccurate, incomplete, outdated, or unsuitable. Review and verify every result before
          relying on it or sharing it. The service is not legal, financial, or professional
          recruitment advice.
        </p>
        <p>
          CareerPilot AI does not promise employment, interviews, improved hiring outcomes, or any
          particular score or result in an applicant tracking system (ATS).
        </p>
      </LegalSection>

      <LegalSection title="Intellectual property">
        <p>
          The service, its branding, and its software are owned by the operator or relevant
          licensors. These terms give you permission to use the service for its intended purpose,
          not ownership of the service itself. AI outputs may not be unique, and their use may be
          subject to applicable law and third-party provider terms.
        </p>
      </LegalSection>

      <LegalSection title="Availability and termination">
        <p>
          The service may change, be interrupted, or become unavailable, and no uptime commitment
          is made. We may suspend or end access if needed to address misuse, security concerns, or
          legal requirements. You may stop using the service and request account deletion through
          the account area.
        </p>
      </LegalSection>

      <LegalSection title="Disclaimer and liability">
        <p>
          To the maximum extent permitted by applicable law, the service is provided on an
          &quot;as is&quot; and &quot;as available&quot; basis without warranties that the service
          will be uninterrupted, error-free, or suitable for a particular purpose. To that extent,
          the operator is not liable for indirect, incidental, special, consequential, or punitive
          loss, including lost data, profits, or employment opportunities arising from use of the
          service. Nothing in these terms limits liability that applicable law does not allow to
          be limited.
        </p>
      </LegalSection>

      <LegalSection title="Changes and contact">
        <p>
          We may update these terms and will show the effective date and version above. Continued
          use after an update is subject to the updated terms where permitted by applicable law.
          Questions can be sent to Akash Bhagat at{' '}
          <a
            href="mailto:aksbhgt@gmail.com"
            className="text-brand-strong underline underline-offset-4 hover:text-ink"
          >
            aksbhgt@gmail.com
          </a>
          .
        </p>
        <p>
          Read the <Link to="/privacy" className="text-brand-strong underline underline-offset-4">Privacy Policy</Link>.
        </p>
      </LegalSection>
    </LegalPage>
  )
}
