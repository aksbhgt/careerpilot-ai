import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { isSnowActive } from '../lib/christmas'

/*
 * Seasonal snow that settles on the red top lines of dashboard cards.
 * - Only on /dashboard and its sub pages (overview, resume, interview, account).
 * - Runs only while isSnowActive() is true (same window as the falling snow, ends Feb 2 2027 00:00 IST).
 * - Hover (or tap) on a card makes its snow slide off; it slowly builds up again.
 * - Pure canvas, pointer-events none, nothing to click, respects reduced motion (static snow, no hover).
 */

const SELECTOR = '[class*="border-t-maroon"],[class*="border-t-brand"],[class*="border-t-rose"]'
const STEP = 3 // px between height samples
const GROW_FIRST_MS = 14000 // first build-up
const GROW_AGAIN_MS = 26000 // build-up after it slid off
const REGROW_DELAY_MS = 4000 // wait after the pointer leaves

function seeded(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

function profile(width, seed, maxH) {
  const cols = Math.max(2, Math.ceil(width / STEP) + 1)
  const out = new Float32Array(cols)
  const a = 0.6 + seeded(seed) * 2
  const b = 0.9 + seeded(seed + 1) * 3
  const c = seeded(seed + 2) * 6
  for (let i = 0; i < cols; i++) {
    const x = i / (cols - 1)
    const wave = 0.62 + 0.2 * Math.sin(x * 6.28 * a + c) + 0.14 * Math.sin(x * 6.28 * b * 3 + c * 2)
    const edge = Math.min(1, Math.sin(Math.PI * Math.min(1, Math.max(0, x))) * 6) // rounded ends
    const lump = seeded(seed * 31 + i) > 0.93 ? 1.18 : 1
    out[i] = Math.max(1.5, maxH * wave * lump * Math.max(0.18, edge))
  }
  return out
}

function SnowCapsInner({ reduced }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    const caps = new Map() // element -> state
    const parts = [] // falling clumps
    let dpr = 1
    let vw = 0
    let vh = 0
    let raf = 0
    let last = performance.now()
    let dirtyUntil = last + 3000
    let seedCounter = 1
    let scanTimer = 0
    const pointer = { x: -1, y: -1, active: false }

    const touch = (ms = 1500) => {
      dirtyUntil = Math.max(dirtyUntil, performance.now() + ms)
    }

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      vw = document.documentElement.clientWidth
      vh = window.innerHeight
      canvas.width = Math.round(vw * dpr)
      canvas.height = Math.round(vh * dpr)
      canvas.style.width = `${vw}px`
      canvas.style.height = `${vh}px`
      touch()
    }

    const maxHeightFor = () => (vw < 640 ? 14 : 22)

    const scan = () => {
      const found = new Set()
      document.querySelectorAll(SELECTOR).forEach((el) => {
        if (el.closest('dialog')) return
        found.add(el)
        if (!caps.has(el)) {
          caps.set(el, {
            seed: seedCounter++ * 7,
            level: reduced ? 1 : 0,
            growMs: GROW_FIRST_MS,
            born: performance.now(),
            freeAt: 0,
            heights: null,
            width: 0,
            maxH: 0,
          })
        }
      })
      for (const el of caps.keys()) if (!found.has(el) || !el.isConnected) caps.delete(el)
      touch()
    }
    const scheduleScan = () => {
      clearTimeout(scanTimer)
      scanTimer = setTimeout(scan, 120)
    }

    const release = (el, st, rect) => {
      if (st.level < 0.25 || !st.heights) return
      const base = rect.top
      for (let i = 0; i < st.heights.length; i += 2) {
        const h = st.heights[i] * st.level
        const x = rect.left + i * STEP
        parts.push({
          x,
          y: base - h,
          w: STEP * 2 + Math.random() * 4,
          h,
          vx: (Math.random() - 0.5) * 50,
          vy: -10 + Math.random() * 30,
          life: 0,
          delay: Math.random() * 0.18,
        })
      }
      st.level = 0
      st.growMs = GROW_AGAIN_MS
      st.freeAt = performance.now() + REGROW_DELAY_MS
      touch(2500)
    }

    const checkHover = () => {
      if (reduced || !pointer.active) return
      for (const [el, st] of caps) {
        const r = el.getBoundingClientRect()
        if (r.width === 0 || r.height === 0) continue
        if (pointer.x >= r.left - 4 && pointer.x <= r.right + 4 && pointer.y >= r.top - 18 && pointer.y <= r.bottom) {
          st.freeAt = performance.now() + REGROW_DELAY_MS
          release(el, st, r)
        }
      }
    }

    const onMove = (e) => {
      pointer.x = e.clientX
      pointer.y = e.clientY
      pointer.active = true
      checkHover()
    }
    const onDown = (e) => {
      if (e.pointerType === 'mouse') return
      onMove(e)
      pointer.active = false
    }
    const onLeave = () => {
      pointer.active = false
    }

    const drawCap = (st, rect, alpha) => {
      const lvl = st.level
      if (lvl <= 0.01) return
      const left = rect.left
      const base = rect.top - 0.5
      const hs = st.heights
      ctx.save()
      ctx.globalAlpha = alpha
      ctx.beginPath()
      ctx.moveTo(left - 2, base + 1)
      ctx.lineTo(left - 2, base - 1)
      for (let i = 0; i < hs.length; i++) {
        const x = left + Math.min(i * STEP, rect.width)
        const y = base - hs[i] * lvl
        const px = left + Math.max(0, (i - 1) * STEP)
        const py = i === 0 ? y : base - hs[i - 1] * lvl
        ctx.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2)
      }
      ctx.lineTo(left + rect.width + 2, base - 1)
      ctx.lineTo(left + rect.width + 2, base + 1)
      ctx.closePath()
      const g = ctx.createLinearGradient(0, base - st.maxH * lvl, 0, base + 1)
      g.addColorStop(0, '#ffffff')
      g.addColorStop(0.6, '#f1f5fb')
      g.addColorStop(1, '#c9d3e3')
      ctx.fillStyle = g
      ctx.shadowColor = 'rgba(180,200,235,0.55)'
      ctx.shadowBlur = 4
      ctx.fill()
      ctx.restore()
    }

    const frame = (now) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const animating = parts.length > 0
      let growing = false
      for (const st of caps.values()) if (st.level < 1 && !reduced) growing = true
      if (!animating && !growing && now > dirtyUntil) return

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, vw, vh)

      for (const [el, st] of caps) {
        const rect = el.getBoundingClientRect()
        if (rect.width < 40 || rect.height < 10) continue
        if (rect.bottom < -40 || rect.top > vh + 40) continue
        const cs = getComputedStyle(el)
        if (cs.visibility === 'hidden' || cs.display === 'none') continue
        const opacity = parseFloat(cs.opacity) || 0

        const maxH = maxHeightFor()
        if (!st.heights || Math.abs(st.width - rect.width) > 1 || st.maxH !== maxH) {
          st.heights = profile(rect.width, st.seed, maxH)
          st.width = rect.width
          st.maxH = maxH
        }

        if (!reduced && now > st.freeAt && st.level < 1 && now - st.born > 700) {
          st.level = Math.min(1, st.level + (dt * 1000) / st.growMs)
        }
        // Ease so it settles softly.
        const shown = reduced ? 1 : 1 - Math.pow(1 - Math.min(1, st.level), 2)
        const eased = { ...st, level: shown }
        const fadeIn = Math.min(1, Math.max(0, (now - st.born - 300) / 600))
        drawCap(eased, rect, Math.min(opacity, fadeIn))
      }

      // Falling clumps
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i]
        p.life += dt
        if (p.life < p.delay) {
          continue
        }
        p.vy += 1300 * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        const t = p.life - p.delay
        const a = Math.max(0, 1 - t / 1.1)
        if (a <= 0 || p.y > vh + 20) {
          parts.splice(i, 1)
          continue
        }
        ctx.globalAlpha = a
        ctx.fillStyle = '#f4f7fc'
        ctx.beginPath()
        ctx.ellipse(p.x, p.y + p.h / 2, p.w / 2, Math.max(2, p.h / 2), 0, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
    }

    resize()
    scan()
    const mo = new MutationObserver(scheduleScan)
    mo.observe(document.body, { childList: true, subtree: true })
    window.addEventListener('resize', resize)
    window.addEventListener('scroll', touch, { passive: true })
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onDown, { passive: true })
    document.addEventListener('pointerleave', onLeave)
    window.addEventListener('blur', onLeave)
    const keepAlive = setInterval(() => touch(800), 1000) // catches layout shifts
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(scanTimer)
      clearInterval(keepAlive)
      mo.disconnect()
      window.removeEventListener('resize', resize)
      window.removeEventListener('scroll', touch)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      document.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
      caps.clear()
      parts.length = 0
    }
  }, [reduced])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{ position: 'fixed', top: 0, left: 0, zIndex: 6, pointerEvents: 'none' }}
    />
  )
}

export default function SnowCaps() {
  const { pathname } = useLocation()
  const [active, setActive] = useState(() => isSnowActive())
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )

  // Re-check the date every minute so the snow caps disappear by themselves after the end date.
  useEffect(() => {
    const id = setInterval(() => setActive(isSnowActive()), 60000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const onDashboard = pathname === '/dashboard' || pathname.startsWith('/dashboard/')
  if (!active || !onDashboard) return null
  return <SnowCapsInner reduced={reduced} />
}
