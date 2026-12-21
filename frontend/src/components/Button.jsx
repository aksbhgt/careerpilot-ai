import { Link } from 'react-router-dom'

const base =
  'inline-flex items-center justify-center gap-2 rounded-none border font-semibold whitespace-nowrap ' +
  'transition-[background-size,color,border-color,transform] duration-300 ease-out active:translate-y-px ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose ' +
  'disabled:pointer-events-none disabled:opacity-50'

// A bone fill that wipes in from the left on hover.
const wipe =
  'bg-no-repeat bg-[linear-gradient(var(--color-bone),var(--color-bone))] bg-[length:0%_100%] hover:bg-[length:100%_100%] hover:text-black'

const variants = {
  primary: `border-transparent bg-brand text-white ${wipe}`,
  secondary: `border-line bg-transparent text-ink hover:border-bone ${wipe}`,
  ghost: 'border-transparent text-ink hover:text-rose',
  danger: `border-transparent bg-red-700 text-white ${wipe}`,
}

const sizes = {
  md: 'h-11 px-4 text-sm',
  lg: 'h-14 px-7 text-base',
}

// Renders a router <Link> when given `to`, a plain <a> when given `href`,
// and a <button> otherwise. Pass type="submit" for form buttons.
export default function Button({ variant = 'primary', size = 'md', to, href, className = '', ...props }) {
  const classes = `${base} ${variants[variant]} ${sizes[size]} ${className}`
  if (to) return <Link to={to} className={classes} {...props} />
  if (href) return <a href={href} className={classes} {...props} />
  return <button type="button" className={classes} {...props} />
}