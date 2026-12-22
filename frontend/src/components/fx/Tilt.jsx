import { motion, useMotionValue, useSpring, useTransform } from 'motion/react'

// Gentle 3D tilt that follows the mouse. Touch and keyboard users get a flat card.
export default function Tilt({ children, className = '', max = 7 }) {
  const px = useMotionValue(0)
  const py = useMotionValue(0)
  const rotateY = useSpring(useTransform(px, [-0.5, 0.5], [-max, max]), { stiffness: 140, damping: 16 })
  const rotateX = useSpring(useTransform(py, [-0.5, 0.5], [max, -max]), { stiffness: 140, damping: 16 })

  const onMove = (e) => {
    if (e.pointerType !== 'mouse') return
    const r = e.currentTarget.getBoundingClientRect()
    px.set((e.clientX - r.left) / r.width - 0.5)
    py.set((e.clientY - r.top) / r.height - 0.5)
  }
  const onLeave = () => {
    px.set(0)
    py.set(0)
  }

  return (
    <div style={{ perspective: 900 }} className={className} onPointerMove={onMove} onPointerLeave={onLeave}>
      <motion.div className="h-full" style={{ rotateX, rotateY, transformStyle: 'preserve-3d' }}>{children}</motion.div>
    </div>
  )
}
