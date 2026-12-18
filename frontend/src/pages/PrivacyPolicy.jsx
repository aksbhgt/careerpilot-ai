import { Link } from 'react-router-dom'
import LegalPage, { LegalSection } from '../components/LegalPage'

export default function PrivacyPolicy() {
  return (
    <LegalPage
      title="Privacy Policy"
      introduction="This policy explains what CareerPilot AI processes when you use the service and how to contact its individual operator, Akash Bhagat."
    >
      <LegalSection title="Information we process">
        <p>
          When you create an account, Supabase Authentication processes your email address and
          password. We also receive your name and store profile details you choose to provide, such
          as your course. Signup records include your 18+ self-declaration, the Terms acceptance,
          Privacy Policy acknowledgement, and the policy version accepted. We do not ask for your
          date of birth or identity documents.
        </p>
        <p>
          If you upload a PDF or DOCX resume, the API temporarily receives the file to validate it
          and extract its text. The application stores the extracted text, file type, page count
          where available, and any target role, analysis, and improved resume it generates. The
          application database does not store the original uploaded file.
        </p>
        <p>
          Interview features store the target role and settings, generated questions, answers you
          submit, evaluations, scores, and related session records. The service also records
          feature-use entries to enforce usage limits.
        </p>
      </LegalSection>

      <LegalSection title="How resume and interview data is used">
        <p>
          Resume files are parsed by the backend to extract text; the original upload is not saved
          as an application record. When you request resume analysis or improvement, the extracted
          resume text and target role are sent to Google Gemini to generate a response. Generated
          analysis and improvement results are saved with the resume record.
        </p>
        <p>
          When you create interview questions using a saved resume, its extracted text and interview
          settings may be sent to Google Gemini. When you submit an answer for evaluation, the
          answer and the relevant question context are sent to Google Gemini. Questions, answers,
          and evaluation results are saved in your interview session.
        </p>
      </LegalSection>

      <LegalSection title="Service providers">
        <p>
          CareerPilot AI uses Cloudflare Pages to serve the frontend, Render to run the API,
          Supabase for authentication and database services, and Google Gemini for requested AI
          features. Upstash may process rate-limiting data when that optional service is configured.
          These providers process information as needed to provide their services and under their
          own terms and privacy notices. We do not make claims here about their retention, model
          training, or processing locations.
        </p>
      </LegalSection>

      <LegalSection title="Retention and deletion">
        <p>
          Application database records remain associated with your account until you delete an
          individual resume or request account deletion. Deleting a resume removes that resume
          record; deleting your account removes the corresponding account-linked records through
          the configured database relationships. We do not state a fixed retention period for
          provider backups, diagnostic logs, or other provider-managed copies; those depend on the
          relevant provider and configuration.
        </p>
        <p>
          You can delete an individual resume from your account. You can request account deletion
          from the account area. For other access, correction, or deletion requests, email{' '}
          <a
            href="mailto:aksbhgt@gmail.com"
            className="text-brand-strong underline underline-offset-4 hover:text-ink"
          >
            aksbhgt@gmail.com
          </a>
          . Provider-managed backups or logs may not be removed at the same time as an application
          record.
        </p>
      </LegalSection>

      <LegalSection title="Security and operational information">
        <p>
          The application uses authentication, user-scoped database access controls, ownership
          checks, HTTPS-related security headers, and a Content Security Policy. These measures
          reduce risk but cannot guarantee absolute security.
        </p>
        <p>
          Application logs record operational events and limited identifiers or error categories.
          The AI client is designed not to log prompts, model output, request bodies, or API keys.
          Hosting and service providers may separately process connection or diagnostic information
          under their own configurations and retention practices.
        </p>
      </LegalSection>

      <LegalSection title="Contact and policy updates">
        <p>
          For privacy requests or questions, contact Akash Bhagat, the individual operator, at{' '}
          <a
            href="mailto:aksbhgt@gmail.com"
            className="text-brand-strong underline underline-offset-4 hover:text-ink"
          >
            aksbhgt@gmail.com
          </a>
          . This policy may be updated; its effective date and version identify the current text.
        </p>
        <p>
          Read the <Link to="/terms" className="text-brand-strong underline underline-offset-4">Terms of Service</Link>.
        </p>
      </LegalSection>
    </LegalPage>
  )
}
