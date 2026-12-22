import { useEffect, useState } from 'react'
import { useReducedMotion } from 'motion/react'

// Types the text out letter by letter. The full text is always in the page for screen readers,
// and the box keeps its final size so nothing jumps while typing.
export default function Typewriter({ text, delay = 450, speed = 16 }) {
  const reduce = useReducedMotion()
  const [count, setCount] = useState(reduce ? text.length : 0)

  useEffect(() => {
    if (reduce) {
      setCount(text.length)
      return undefined
    }
    setCount(0)
    let timer
    const start = setTimeout(() => {
      let i = 0
      timer = setInterval(() => {
        i += 1
        setCount(i)
        if (i >= text.length) clearInterval(timer)
      }, speed)
    }, delay)
    return () => {
      clearTimeout(start)
      clearInterval(timer)
    }
  }, [text, delay, speed, reduce])

  return (
    <span className="relative block">
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="invisible">{text}</span>
      <span aria-hidden="true" className="absolute inset-0">
        {text.slice(0, count)}
        {count < text.length && <span className="ml-0.5 inline-block h-[1em] w-0.5 translate-y-[0.15em] animate-pulse bg-rose" />}
      </span>
    </span>
  )
}
