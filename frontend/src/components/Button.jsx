import { Link } from 'react-router-dom'

const base =
  'inline-flex items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap ' +
  'transition-colors duration-150 active:translate-y-px ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ' +
  'disabled:pointer-events-none disabled:opacity-50'

const variants = {
  primary: 'bg-brand text-white hover:bg-brand-strong',
  secondary: 'border border-line bg-white text-ink hover:border-ink/30 hover:bg-brand-soft/50',
  ghost: 'text-ink hover:bg-brand-soft',
  danger: 'bg-red-700 text-white hover:bg-red-800',
}

const sizes = {
  md: 'h-11 px-4 text-sm',
  lg: 'h-12 px-6 text-base',
}

// Renders a router <Link> when given `to`, a plain <a> when given `href`,
// and a <button> otherwise. Pass type="submit" for form buttons.
export default function Button({ variant = 'primary', size = 'md', to, href, className = '', ...props }) {
  const classes = `${base} ${variants[variant]} ${sizes[size]} ${className}`
  if (to) return <Link to={to} className={classes} {...props} />
  if (href) return <a href={href} className={classes} {...props} />
  return <button type="button" className={classes} {...props} />
}
