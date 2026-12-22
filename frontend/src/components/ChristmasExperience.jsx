import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useReducedMotion } from 'motion/react'
import {
  CHRISTMAS_AUDIO_SRC,
  CHRISTMAS_DEFAULT_VOLUME,
  createChristmasAudioController,
  getSnowflakeCount,
  isChristmasThemeActive,
  isSnowActive,
  shouldShowChristmasDecorations,
  shouldShowSnow,
} from '../lib/christmas'

/*
  Temporary Christmas overlay for CareerPilot AI.

  - Decorations and music follow isChristmasThemeActive (ends 2 Jan 2027, 00:00 IST).
  - Snowfall follows isSnowActive (ends 2 Feb 2027, 00:00 IST). Both live in lib/christmas.js.
  - There is no audio control. Music starts on the first genuine interaction and loops.
  - Everything is decoration: pointer-events are off, nothing is focusable, and it is hidden from
    assistive technology. Motion stops when the visitor prefers reduced motion.
  - Trees and reindeer only appear in the empty side gutters of wide screens, so they never sit
    on top of page content. Narrow screens get the lights, garland and hanging ornaments.
*/

const CSS = `
.cc-fixed{position:fixed;pointer-events:none;user-select:none;-webkit-user-select:none}
.cc-snow{inset:0;z-index:5}
.cc-lights{top:0;left:0;right:0;z-index:45;height:56px;overflow:hidden}
.cc-lights svg{display:block}
.cc-scene{bottom:6px;z-index:12;display:none;align-items:flex-end;gap:6px}
.cc-scene svg{display:block;overflow:visible;filter:drop-shadow(0 0 14px rgba(255,214,140,.16))}
.cc-tree{width:78px;height:auto}
.cc-tree-sm{width:72px;height:auto}
.cc-deer{width:88px;height:auto}
.cc-left{left:6px}
.cc-right{right:6px}
.cc-flip{transform:scaleX(-1)}

/* Landing page: the side gutters are empty from 1280px up. */
@media (min-width:1280px){.cc-landing .cc-scene{display:flex}.cc-landing .cc-left .cc-tree{display:none}.cc-landing .cc-right .cc-deer{display:none}}
@media (min-width:1536px){.cc-landing .cc-left .cc-tree,.cc-landing .cc-right .cc-deer{display:block}.cc-landing .cc-tree{width:104px}.cc-landing .cc-deer{width:118px}}
/* Dashboard: only the right gutter is free, and only on very wide screens. */
.cc-dash .cc-left{display:none!important}
@media (min-width:1366px){.cc-dash .cc-scene{display:flex}.cc-dash .cc-right .cc-deer{display:none}}
@media (min-width:1600px){.cc-dash .cc-right .cc-deer{display:block}}

@keyframes cc-twinkle{0%,100%{opacity:.35}50%{opacity:1}}
@keyframes cc-twinkle-b{0%,100%{opacity:.9}45%{opacity:.3}}
@keyframes cc-sway{from{transform:rotate(-3.2deg)}to{transform:rotate(3.2deg)}}
@keyframes cc-pulse{0%,100%{opacity:.3;transform:scale(.9)}50%{opacity:.75;transform:scale(1.15)}}
@keyframes cc-nose{0%,100%{opacity:.45}50%{opacity:1}}
.cc-t1{animation:cc-twinkle 2.6s ease-in-out infinite}
.cc-t2{animation:cc-twinkle-b 3.4s ease-in-out .5s infinite}
.cc-t3{animation:cc-twinkle 4.1s ease-in-out 1.1s infinite}
.cc-sway{transform-box:fill-box;transform-origin:50% 0;animation:cc-sway 5.5s ease-in-out infinite alternate}
.cc-sway:nth-of-type(2n){animation-duration:6.7s;animation-delay:-2s}
.cc-sway:nth-of-type(3n){animation-duration:4.9s;animation-delay:-3.5s}
.cc-star{transform-box:fill-box;transform-origin:50% 50%;animation:cc-pulse 3.2s ease-in-out infinite}
.cc-nose{animation:cc-nose 2.2s ease-in-out infinite}

/* No motion when the visitor asks for less of it. */
[data-cc-still] *{animation:none!important}
@media (prefers-reduced-motion:reduce){.cc-fixed *{animation:none!important}}
`

function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])
  return now
}

// Width of the page area (without the scrollbar), kept in step with resizes.
function useViewportWidth() {
  const read = () => (typeof document === 'undefined' ? 1280 : document.documentElement.clientWidth)
  const [width, setWidth] = useState(read)
  useEffect(() => {
    let raf = 0
    const onResize = () => {
      if (raf) return
      raf = window.requestAnimationFrame(() => {
        raf = 0
        setWidth(read())
      })
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      if (raf) window.cancelAnimationFrame(raf)
    }
  }, [])
  return width
}


// Finds the empty stretches along the top of the page (between the logo, the links and the buttons,
// or beside the sidebar) and returns where ornaments can hang without covering anything.
function useOrnamentSlots(width, pathname) {
  const [xs, setXs] = useState([])
  useEffect(() => {
    const measure = () => {
      const taken = [...document.querySelectorAll('header a, header button, aside')]
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.height > 0)
        .map((r) => [r.left - 16, r.right + 16])
        .sort((a, b) => a[0] - b[0])
      const gaps = []
      let cursor = 10
      for (const [from, to] of taken) {
        if (from - cursor >= 46) gaps.push([cursor, from])
        cursor = Math.max(cursor, to)
      }
      if (width - 10 - cursor >= 46) gaps.push([cursor, width - 10])
      const max = width < 640 ? 2 : 5
      const picked = gaps
        .sort((a, b) => b[1] - b[0] - (a[1] - a[0]))
        .slice(0, max)
        .flatMap(([a, b]) => (b - a > 380 && max > 2 ? [a + (b - a) / 3, a + ((b - a) * 2) / 3] : [(a + b) / 2]))
        .slice(0, max)
        .sort((a, b) => a - b)
      setXs(picked)
    }
    measure()
    const timers = [350, 1400].map((ms) => window.setTimeout(measure, ms))
    return () => timers.forEach(window.clearTimeout)
  }, [width, pathname])
  return xs
}

/* ------------------------------------------------------------------ snow (unchanged) */

function SnowCanvas({ reducedMotion }) {
  const ref = useRef(null)

  useEffect(() => {
    if (reducedMotion) return undefined
    const canvas = ref.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined

    let raf = 0
    let width = 0
    let height = 0
    let dpr = 1
    let flakes = []
    let running = true

    const makeFlake = (randomY = true) => ({
      x: Math.random() * width,
      y: randomY ? Math.random() * height : -10,
      r: 1 + Math.random() * 2.2,
      v: 0.35 + Math.random() * 0.8,
      drift: (Math.random() - 0.5) * 0.35,
      a: 0.25 + Math.random() * 0.45,
    })

    const resize = () => {
      width = window.innerWidth
      height = window.innerHeight
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const count = getSnowflakeCount({ reducedMotion: false, isMobile: width < 768 })
      flakes = Array.from({ length: count }, () => makeFlake(true))
    }

    const draw = () => {
      if (!running) return
      ctx.clearRect(0, 0, width, height)
      for (const f of flakes) {
        f.y += f.v
        f.x += f.drift + Math.sin(f.y / 30) * 0.15
        if (f.y > height + 8) {
          f.y = -8
          f.x = Math.random() * width
        }
        if (f.x < -10) f.x = width + 10
        if (f.x > width + 10) f.x = -10
        ctx.beginPath()
        ctx.fillStyle = `rgba(245, 241, 232, ${f.a})`
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2)
        ctx.fill()
      }
      raf = window.requestAnimationFrame(draw)
    }

    const onVisibility = () => {
      if (document.hidden) {
        running = false
        if (raf) window.cancelAnimationFrame(raf)
        raf = 0
      } else if (!running) {
        running = true
        raf = window.requestAnimationFrame(draw)
      }
    }

    resize()
    draw()
    window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      running = false
      if (raf) window.cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [reducedMotion])

  if (reducedMotion) return null
  return <canvas ref={ref} aria-hidden="true" className="cc-fixed cc-snow" />
}

/* ------------------------------------------------------------------ lights + garland */

const BULBS = ['#fff1d0', '#ffd98a', '#f6c453', '#ffe7b0', '#e9a23b', '#fff1d0', '#d94a66']
const ORNAMENT_KINDS = ['bauble-maroon', 'star', 'bell', 'bauble-bone', 'bauble-gold']

// One wire is a pine garland with berries, the other a thin gold wire. Their swags are offset by
// half a span, so the two cross over each other. Bulbs hang along both.
function buildLights(width, xs) {
  const span = width < 640 ? 118 : width < 1024 ? 156 : 196
  const gap = width < 640 ? 24 : 28
  const wires = [
    { id: 'garland', offset: 0, y0: 1, cy: 18 },
    { id: 'gold', offset: span / 2, y0: 2, cy: 12 },
  ]
  const yAt = (w, t) => (1 - t) ** 2 * w.y0 + 2 * (1 - t) * t * w.cy + t ** 2 * w.y0

  const built = wires.map((w) => {
    const start = w.offset - span
    const swags = Math.ceil((width - start) / span) + 1
    let d = `M${start} ${w.y0}`
    const bulbs = []
    const berries = []
    for (let k = 0; k < swags; k += 1) {
      const x0 = start + k * span
      d += ` Q${x0 + span / 2} ${w.cy} ${x0 + span} ${w.y0}`
      const count = Math.round(span / gap)
      for (let j = 0; j < count; j += 1) {
        const t = (j + 0.5) / count
        const x = x0 + span * t
        if (x < 5 || x > width - 5) continue
        bulbs.push({ x, y: yAt(w, t), color: BULBS[(k * 3 + j + (w.id === 'gold' ? 2 : 0)) % BULBS.length], phase: (k + j) % 3 })
      }
      if (w.id === 'garland') {
        ;[0.22, 0.5, 0.78].forEach((t) => {
          const x = x0 + span * t
          if (x > 4 && x < width - 4) berries.push({ x, y: yAt(w, t) })
        })
      }
    }
    return { ...w, d, bulbs, berries }
  })

  const garland = wires[0]
  const ornaments = xs.map((x, i) => {
    const local = ((x - (garland.offset - span)) % span + span) % span / span
    return { x: Math.round(x), y: yAt(garland, local), kind: ORNAMENT_KINDS[(i + 1) % ORNAMENT_KINDS.length], len: 15 + (i % 2) * 5 }
  })
  return { wires: built, ornaments }
}

function Ornament({ x, y, kind, len }) {
  const cy = y + len
  return (
    <g className="cc-sway">
      <line x1={x} y1={y} x2={x} y2={cy} stroke="#e7c06a" strokeOpacity=".75" strokeWidth=".8" />
      {kind.startsWith('bauble') && (
        <>
          <rect x={x - 1.6} y={cy - 1} width="3.2" height="2.6" rx=".6" fill="#e7c06a" />
          <circle cx={x} cy={cy + 6} r="6" fill={kind === 'bauble-maroon' ? '#921830' : kind === 'bauble-gold' ? '#e0a93b' : '#eee9e4'} />
          <circle cx={x} cy={cy + 6} r="6" fill="none" stroke="#000" strokeOpacity=".2" strokeWidth=".6" />
          <ellipse cx={x - 2} cy={cy + 3.6} rx="1.7" ry="1" fill="#fff" fillOpacity=".55" transform={`rotate(-30 ${x - 2} ${cy + 3.6})`} />
          <path d={`M${x - 5} ${cy + 6.5} Q${x} ${cy + 9} ${x + 5} ${cy + 6.5}`} fill="none" stroke={kind === 'bauble-bone' ? '#921830' : '#e7c06a'} strokeWidth=".9" />
        </>
      )}
      {kind === 'star' && (
        <>
          <circle cx={x} cy={cy + 6} r="9" fill="#ffd98a" fillOpacity=".18" className="cc-star" />
          <path
            d={`M${x} ${cy - 1} L${x + 2.6} ${cy + 4.2} L${x + 8.2} ${cy + 4.9} L${x + 4} ${cy + 8.6} L${x + 5.2} ${cy + 14.2} L${x} ${cy + 11.3} L${x - 5.2} ${cy + 14.2} L${x - 4} ${cy + 8.6} L${x - 8.2} ${cy + 4.9} L${x - 2.6} ${cy + 4.2} Z`}
            fill="#f6c453"
            stroke="#b8862b"
            strokeWidth=".5"
            strokeLinejoin="round"
          />
        </>
      )}
      {kind === 'bell' && (
        <>
          <path d={`M${x - 5.5} ${cy + 10} C${x - 5.5} ${cy + 2} ${x - 3} ${cy} ${x} ${cy} C${x + 3} ${cy} ${x + 5.5} ${cy + 2} ${x + 5.5} ${cy + 10} L${x + 7} ${cy + 11.6} L${x - 7} ${cy + 11.6} Z`} fill="#e0a93b" stroke="#a87821" strokeWidth=".5" strokeLinejoin="round" />
          <path d={`M${x - 3.2} ${cy + 3} C${x - 3.6} ${cy + 6} ${x - 3.6} ${cy + 8} ${x - 3.8} ${cy + 10}`} stroke="#fff" strokeOpacity=".5" strokeWidth=".9" fill="none" strokeLinecap="round" />
          <circle cx={x} cy={cy + 13.2} r="1.7" fill="#7a5316" />
          <path d={`M${x - 3} ${cy - 0.5} q3 -3 6 0`} stroke="#921830" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </>
      )}
    </g>
  )
}

function StringLights({ width, xs }) {
  const { wires, ornaments } = useMemo(() => buildLights(width, xs), [width, xs])
  const gid = useId().replace(/:/g, '')
  const [garland, gold] = wires
  return (
    <div aria-hidden="true" className="cc-fixed cc-lights">
      <svg width={width} height="56" viewBox={`0 0 ${width} 56`}>
        <defs>
          <radialGradient id={`${gid}-glow`}>
            <stop offset="0" stopColor="#ffd98a" stopOpacity=".7" />
            <stop offset="1" stopColor="#ffd98a" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${gid}-wash`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f6c453" stopOpacity=".16" />
            <stop offset="1" stopColor="#f6c453" stopOpacity="0" />
          </linearGradient>
        </defs>

        <rect x="0" y="0" width={width} height="34" fill={`url(#${gid}-wash)`} />

        {/* gold wire */}
        <path d={gold.d} fill="none" stroke="#e7c06a" strokeOpacity=".8" strokeWidth=".9" />
        {/* pine garland */}
        <path d={garland.d} fill="none" stroke="#12342a" strokeWidth="4.4" strokeLinecap="round" />
        <path d={garland.d} fill="none" stroke="#2d6a4d" strokeWidth="3" strokeLinecap="round" strokeDasharray="1.2 2.2" />
        <path d={garland.d} fill="none" stroke="#5a9a76" strokeWidth="1.1" strokeLinecap="round" strokeDasharray="0.8 4.6" strokeDashoffset="2" />
        {garland.berries.map((b, i) => (
          <g key={`b${i}`}>
            <circle cx={b.x - 1.6} cy={b.y + 1} r="1.9" fill="#b3243e" />
            <circle cx={b.x + 1.8} cy={b.y + 0.4} r="1.9" fill="#921830" />
            <circle cx={b.x - 2.1} cy={b.y + 0.4} r=".6" fill="#fff" fillOpacity=".6" />
          </g>
        ))}

        {[gold, garland].map((wire) =>
          wire.bulbs.map((b, i) => (
            <g key={`${wire.id}${i}`}>
              <line x1={b.x} y1={b.y} x2={b.x} y2={b.y + 3} stroke="#12342a" strokeWidth=".9" />
              <circle cx={b.x} cy={b.y + 7} r="7" fill={`url(#${gid}-glow)`} className={`cc-t${b.phase + 1}`} />
              <ellipse cx={b.x} cy={b.y + 7.2} rx="2.1" ry="3.2" fill={b.color} />
              <ellipse cx={b.x - 0.7} cy={b.y + 6} rx=".6" ry="1.1" fill="#fff" fillOpacity=".7" />
            </g>
          )),
        )}

        {ornaments.map((o) => (
          <Ornament key={o.x} {...o} />
        ))}
      </svg>
    </div>
  )
}

/* ------------------------------------------------------------------ trees and reindeer */

const TIERS = [
  { top: 16, bot: 44, hw: 17 },
  { top: 34, bot: 66, hw: 25 },
  { top: 56, bot: 90, hw: 33 },
  { top: 78, bot: 114, hw: 41 },
]
const BAUBLES = [
  [46, 37, 'g'], [55, 30, 'm'],
  [38, 58, 'b'], [60, 52, 'm'], [50, 64, 'g'],
  [31, 83, 'm'], [66, 79, 'g'], [49, 87, 'b'],
  [29, 106, 'g'], [71, 101, 'm'], [47, 108, 'b'], [57, 93, 'g'], [40, 96, 'm'],
]
const TREE_LIGHTS = [
  [44, 28], [56, 38], [40, 48], [60, 60], [34, 70], [52, 74], [68, 86], [40, 92], [58, 100], [26, 98], [74, 108], [50, 100], [64, 70], [36, 60],
]
const BAUBLE_FILL = { g: '#e0a93b', m: '#921830', b: '#eee9e4' }

function Tree({ className, uid }) {
  const id = `${uid}-tree`
  const tier = (t) =>
    `M50 ${t.top} L${50 + t.hw} ${t.bot} Q${50 + t.hw * 0.5} ${t.bot + 7} 50 ${t.bot + 2} Q${50 - t.hw * 0.5} ${t.bot + 7} ${50 - t.hw} ${t.bot} Z`
  return (
    <svg className={className} viewBox="0 0 100 140" fill="none">
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3f8460" />
          <stop offset="1" stopColor="#173f2d" />
        </linearGradient>
        <radialGradient id={`${id}-h`}>
          <stop offset="0" stopColor="#ffd98a" stopOpacity=".8" />
          <stop offset="1" stopColor="#ffd98a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe7a8" />
          <stop offset="1" stopColor="#e0a93b" />
        </linearGradient>
        <clipPath id={`${id}-r`}>
          <rect x="50" y="0" width="50" height="140" />
        </clipPath>
      </defs>
      <ellipse cx="50" cy="134" rx="46" ry="4" fill="#eee9e4" fillOpacity=".2" />
      <rect x="44" y="116" width="12" height="14" fill="#3b2519" />
      {[...TIERS].reverse().map((t, i) => (
        <g key={i}>
          <path d={tier(t)} fill={`url(#${id}-g)`} />
          <path d={tier(t)} fill="#04160e" fillOpacity=".25" clipPath={`url(#${id}-r)`} />
          <path d={`M${50 - t.hw * 0.8} ${t.bot - 4} Q50 ${t.bot + 6} ${50 + t.hw * 0.8} ${t.bot - 4}`} stroke="#e7c06a" strokeWidth="1.3" strokeLinecap="round" />
          <ellipse cx={50 - t.hw * 0.9} cy={t.bot - 0.5} rx="4.5" ry="2" fill="#eee9e4" fillOpacity=".85" />
          <ellipse cx={50 + t.hw * 0.9} cy={t.bot - 0.5} rx="4.5" ry="2" fill="#eee9e4" fillOpacity=".75" />
        </g>
      ))}
      {BAUBLES.map(([x, y, c], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r="3.1" fill={BAUBLE_FILL[c]} />
          <circle cx={x - 1} cy={y - 1.1} r=".9" fill="#fff" fillOpacity=".65" />
        </g>
      ))}
      {TREE_LIGHTS.map(([x, y], i) => (
        <g key={i} className={`cc-t${(i % 3) + 1}`}>
          <circle cx={x} cy={y} r="4.2" fill={`url(#${id}-h)`} />
          <circle cx={x} cy={y} r="1.3" fill="#fff1d0" />
        </g>
      ))}
      <circle cx="50" cy="9" r="12" fill={`url(#${id}-h)`} className="cc-star" />
      <path d="M50 2 L52.6 7.6 L58.7 8.3 L54.2 12.4 L55.5 18.4 L50 15.4 L44.5 18.4 L45.8 12.4 L41.3 8.3 L47.4 7.6 Z" fill={`url(#${id}-s)`} stroke="#b8862b" strokeWidth=".5" strokeLinejoin="round" />
      {/* gifts */}
      <rect x="16" y="121" width="17" height="12" fill="#921830" />
      <rect x="23.2" y="121" width="2.6" height="12" fill="#e7c06a" />
      <rect x="16" y="125.6" width="17" height="2.4" fill="#e7c06a" />
      <path d="M24.5 121 q-5 -5 -7 -1 q2 3 7 1 q5 2 7 -1 q-2 -4 -7 1" fill="none" stroke="#e7c06a" strokeWidth="1.2" />
      <rect x="66" y="124" width="14" height="9" fill="#eee9e4" />
      <rect x="71.4" y="124" width="2.6" height="9" fill="#921830" />
      <rect x="82" y="127" width="9" height="6" fill="#e0a93b" />
      <rect x="85.4" y="127" width="2" height="6" fill="#7a1023" />
    </svg>
  )
}

function Reindeer({ className, uid, nose = false }) {
  const id = `${uid}-deer`
  const leg = { stroke: `url(#${id}-b)`, strokeWidth: 6.2, strokeLinecap: 'round', fill: 'none' }
  const antler = { stroke: '#e7c06a', strokeWidth: 2.1, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' }
  return (
    <svg className={className} viewBox="0 0 160 150" fill="none">
      <defs>
        <linearGradient id={`${id}-b`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f4eee7" />
          <stop offset="1" stopColor="#bcae9a" />
        </linearGradient>
        <radialGradient id={`${id}-h`}>
          <stop offset="0" stopColor="#ffd98a" stopOpacity=".85" />
          <stop offset="1" stopColor="#ffd98a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="80" cy="146" rx="52" ry="3.6" fill="#eee9e4" fillOpacity=".18" />
      {/* far legs */}
      <g opacity=".62">
        <path d="M93 96 L89 120 L91 140" {...leg} />
        <path d="M68 96 L72 118 L70 140" {...leg} />
      </g>
      {/* far antler */}
      <g opacity=".55" transform="translate(10 3) translate(132 22) scale(1.5) translate(-132 -22)">
        <path d="M132 22 C130 14 126 8 118 2 M129 15 L120 14 M126 10 L125 2 M123 6 L115 5 M121 4 L120 -3" {...antler} strokeWidth="1.5" />
      </g>
      {/* tail, body, neck, head */}
      <circle cx="42" cy="66" r="5" fill="#f4eee7" />
      <path d="M43 70 C42 57 60 52 80 54 C100 55 116 59 118 72 C119 84 111 92 99 92 C92 87 70 87 64 92 C52 92 44 82 43 70 Z" fill={`url(#${id}-b)`} />
      <path d="M96 62 C104 50 110 40 120 28 L137 38 C130 48 126 60 120 76 Z" fill="#eee7dd" />
      <path d="M121 29 C125 20 138 19 147 25 C154 30 158 37 153 41 C149 45 141 43 136 45 C127 47 119 39 121 29 Z" fill="#f4eee7" />
      <path d="M122 25 C118 19 117 15 120 12 C125 14 128 19 128 24 Z" fill="#d8cdbd" />
      <circle cx="139" cy="30" r="1.8" fill="#14100f" />
      <circle cx="139.6" cy="29.4" r=".6" fill="#fff" />
      {nose ? (
        <>
          <circle cx="154.5" cy="37" r="7" fill="#e2677b" fillOpacity=".5" className="cc-nose" />
          <circle cx="154" cy="37.4" r="3.1" fill="#e2677b" />
        </>
      ) : (
        <circle cx="154" cy="37.4" r="2.5" fill="#3a2a2a" />
      )}
      {/* scarf + bell */}
      <path d="M101 57 C109 65 118 64 126 55 L131 61 C121 73 107 73 99 64 Z" fill="#921830" />
      <path d="M108 68 L103 90 L112 87 L115 70 Z" fill="#7a1023" />
      <path d="M104 80 l8 -2" stroke="#e7c06a" strokeWidth="1.2" />
      <circle cx="119" cy="68.5" r="3.4" fill="#e0a93b" stroke="#a87821" strokeWidth=".5" />
      <circle cx="119" cy="70" r=".8" fill="#7a5316" />
      {/* near legs */}
      <path d="M102 94 L103 120 L101 141" {...leg} />
      <path d="M58 94 C55 108 62 121 58 141" {...leg} />
      <g fill="#3a2a2a">
        <rect x="97.6" y="139" width="7" height="4.2" rx="1.4" />
        <rect x="54.6" y="139" width="7" height="4.2" rx="1.4" />
      </g>
      {/* near antler, with a few lights */}
      <g transform="translate(132 22) scale(1.5) translate(-132 -22)">
        <path d="M132 22 C130 14 126 8 118 2 M129 15 L120 14 M126 10 L125 2 M123 6 L115 5 M121 4 L120 -3" {...antler} strokeWidth="1.5" />
        {[[118, 2, 1], [120, 14, 2], [125, 2, 3], [115, 5, 1], [120, -3, 2], [129, 15, 3]].map(([x, y, p], i) => (
          <g key={i} className={`cc-t${p}`}>
            <circle cx={x} cy={y} r="3.4" fill={`url(#${id}-h)`} />
            <circle cx={x} cy={y} r="1" fill="#fff1d0" />
          </g>
        ))}
      </g>
    </svg>
  )
}

function Scene({ side, uid, small = false }) {
  const treeClass = small ? 'cc-tree-sm' : 'cc-tree'
  if (side === 'left') {
    return (
      <div className="cc-fixed cc-scene cc-left" aria-hidden="true">
        <Tree className={treeClass} uid={`${uid}l`} />
        <Reindeer className="cc-deer" uid={`${uid}l`} nose />
      </div>
    )
  }
  return (
    <div className="cc-fixed cc-scene cc-right" aria-hidden="true">
      <div className="cc-flip cc-deer">
        <Reindeer className="cc-deer" uid={`${uid}r`} />
      </div>
      <Tree className={treeClass} uid={`${uid}r`} />
    </div>
  )
}

function PageDecorations({ dashboard, pathname }) {
  const width = useViewportWidth()
  const xs = useOrnamentSlots(width, pathname)
  const uid = useId().replace(/:/g, '')
  return (
    <div className={dashboard ? 'cc-dash' : 'cc-landing'}>
      <StringLights width={width} xs={xs} />
      <Scene side="left" uid={uid} />
      <Scene side="right" uid={uid} small={dashboard} />
    </div>
  )
}

/* ------------------------------------------------------------------ the overlay */

export default function ChristmasExperience() {
  const reducedMotion = useReducedMotion()
  const now = useNow(60_000)
  const themeActive = isChristmasThemeActive(now)
  const snowActive = isSnowActive(now)
  const { pathname } = useLocation()
  const showDecorations = themeActive && shouldShowChristmasDecorations(pathname)
  const dashboard = pathname === '/dashboard' || pathname.startsWith('/dashboard/')

  const audioRef = useRef(null)
  const controllerRef = useRef(null)

  // Create the audio + controller only while the Christmas theme/music window is open.
  useEffect(() => {
    if (!themeActive) return undefined
    const audio = new Audio(CHRISTMAS_AUDIO_SRC)
    audio.preload = 'none'
    audio.loop = true
    audio.muted = false
    audio.volume = CHRISTMAS_DEFAULT_VOLUME
    const controller = createChristmasAudioController(audio, { defaultVolume: CHRISTMAS_DEFAULT_VOLUME })
    audioRef.current = audio
    controllerRef.current = controller

    const onError = () => controller.markUnavailable('Music could not be loaded.')
    audio.addEventListener('error', onError)

    return () => {
      audio.removeEventListener('error', onError)
      try { audio.pause() } catch { /* ignore */ }
      audio.src = ''
      audioRef.current = null
      controllerRef.current = null
    }
  }, [themeActive])

  // Start the music on the visitor's first genuine interaction. Browsers only accept some events as
  // a real gesture (a touch counts on release, not on press), so keep trying until playback starts.
  useEffect(() => {
    if (!themeActive) return undefined
    let done = false
    let busy = false
    const events = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']
    const remove = () => events.forEach((name) => document.removeEventListener(name, handler))
    async function handler() {
      if (done || busy) return
      const controller = controllerRef.current
      if (!controller) return
      if (!controller.getState().available) {
        done = true
        remove()
        return
      }
      busy = true
      const state = await controller.startFromInteraction()
      busy = false
      if (state.playing || !state.available) {
        done = true
        remove()
      }
    }
    events.forEach((name) => document.addEventListener(name, handler, { passive: true }))
    return () => {
      done = true
      remove()
    }
  }, [themeActive])

  // Pause when the tab is hidden; resume only if the music had already started.
  useEffect(() => {
    if (!themeActive) return undefined
    const onVisibility = () => {
      const controller = controllerRef.current
      if (!controller) return
      try {
        const result = controller.handleVisibilityChange(document.hidden)
        if (result && typeof result.catch === 'function') result.catch(() => {})
      } catch { /* ignore */ }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [themeActive])

  // When the Christmas window closes, make sure the music stops.
  useEffect(() => {
    if (themeActive) return
    const audio = audioRef.current
    if (audio) {
      try { audio.pause() } catch { /* ignore */ }
    }
  }, [themeActive])

  const showSnow = shouldShowSnow({ active: snowActive, reducedMotion })

  if (!snowActive && !themeActive) return null

  return (
    <div data-cc-still={reducedMotion ? '' : undefined}>
      {themeActive && <style>{CSS}</style>}
      {showSnow && <SnowCanvas reducedMotion={reducedMotion} />}
      {showDecorations && <PageDecorations dashboard={dashboard} pathname={pathname} />}
    </div>
  )
}
