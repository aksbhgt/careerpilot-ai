import ComingSoon from '../../components/dashboard/ComingSoon'

export default function Account() {
  return (
    <ComingSoon
      title="Account"
      intro="Manage your details and your data."
      listTitle="What it will include"
      items={[
        'Update your name and course.',
        'See what we have stored about you.',
        'Delete a resume, or your whole account and everything stored with it.',
      ]}
    />
  )
}
