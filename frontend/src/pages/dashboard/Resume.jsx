import ComingSoon from '../../components/dashboard/ComingSoon'

export default function Resume() {
  return (
    <ComingSoon
      title="Resume"
      intro="One guided flow to analyze your resume and improve it."
      listTitle="How it will work"
      ordered
      items={[
        'Upload your resume as a PDF or DOCX (up to 2 MB) and choose the role you want.',
        'See your ATS score, missing skills and the sections that need work.',
        'Improve your bullets and summary, using only facts from your resume.',
        'Download the improved resume as a PDF.',
      ]}
    />
  )
}
