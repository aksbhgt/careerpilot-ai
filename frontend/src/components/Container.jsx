const sizes = {
  default: 'max-w-6xl',
  narrow: 'max-w-3xl', // forms and text-heavy pages
}

export default function Container({ as: Tag = 'div', size = 'default', className = '', ...props }) {
  return <Tag className={`mx-auto w-full px-4 sm:px-6 lg:px-8 ${sizes[size]} ${className}`} {...props} />
}
