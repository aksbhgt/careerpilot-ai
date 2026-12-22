// One list drives the sidebar, the mobile menu and the overview cards.
// `icon` is an SVG path (24x24 grid). Items without `card: true` stay out of the cards.
export const dashboardNav = [
  {
    to: '/',
    label: 'Home',
    end: true,
    icon: 'M3 10.5 12 3l9 7.5V21h-6v-5h-6v5H3z',
  },
  {
    to: '/dashboard',
    label: 'Overview',
    end: true,
    icon: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  },
  {
    to: '/dashboard/resume',
    label: 'Resume',
    icon: 'M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5',
    card: true,
    ready: true,
    title: 'Your resumes',
    description: 'Upload a resume and manage the ones you saved. Analysis and improvements come next.',
  },
  {
    to: '/dashboard/interview',
    label: 'Interview prep',
    icon: 'M4 5h16v11H9l-5 4z',
    card: true,
    ready: true,
    title: 'Practice for your interview',
    description:
      'Practise role-specific interview questions and review AI-generated feedback on your answers.',
  },
  {
    to: '/dashboard/account',
    label: 'Account',
    icon: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 3.6-6 8-6s8 2 8 6',
    card: true,
    ready: true,
    title: 'Your account',
    description: 'View your account details, update your profile, or delete your account and its data.',
  },
]
