import { Link } from 'react-router-dom'

// Two stacked upward chevrons: rank insignia, a nod to "pilot" and to moving up.
export function LogoMark({ className = 'size-7' }) {
  return (
    <svg viewBox="0 0 32 32" className={`${className} origin-center transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:-translate-y-0.5 group-hover:scale-110 group-hover:-rotate-6 group-active:scale-95 hover:-translate-y-0.5 hover:scale-110 hover:-rotate-6`} aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#921830" />
      <path
        d="M9 16l7-6 7 6M9 23l7-6 7 6"
        fill="none"
        stroke="#eee9e4"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export default function Logo({ to = '/', label = 'CareerPilot AI home' }) {
  return (
    <Link
      to={to}
      aria-label={label}
      className="group inline-flex items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-rose"
    >
      <LogoMark />
      <span className="font-display text-lg font-semibold tracking-tight transition-transform duration-300 group-hover:translate-x-0.5">CareerPilot AI</span>
    </Link>
  )
}
