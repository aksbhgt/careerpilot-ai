import { Link } from 'react-router-dom'

export default function TextLink({ to, children }) {
  return (
    <Link
      to={to}
      className="rounded-sm font-medium text-brand-strong underline underline-offset-4 hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
    >
      {children}
    </Link>
  )
}
