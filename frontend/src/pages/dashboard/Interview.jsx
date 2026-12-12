import ComingSoon from '../../components/dashboard/ComingSoon'

export default function Interview() {
  return (
    <ComingSoon
      title="Interview prep"
      intro="Practice for the role you want."
      listTitle="What it will include"
      items={[
        'Technical and HR questions for your target role.',
        'Suggested answers to learn from.',
        'A text mock interview with feedback on each answer.',
      ]}
    />
  )
}
