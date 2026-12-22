import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useReducedMotion } from 'motion/react'
import {
  CHRISTMAS_AUDIO_SRC,
  CHRISTMAS_DEFAULT_VOLUME,
  createChristmasAudioController,
  getSnowflakeCount,
  isChristmasActive,
  shouldShowChristmasDecorations,
  shouldShowSnow,
} from '../lib/christmas'

function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])
  return now
}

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
  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[5]" />
}

function CornerDecor({ className, children }) {
  return (
    <div aria-hidden="true" className={`pointer-events-none fixed z-[5] select-none ${className}`}>
      {children}
    </div>
  )
}

function GlobalDecorations() {
  // Small, tasteful edge decorations using palette accents; no interaction, no layout impact.
  const item = 'opacity-70 drop-shadow-[0_0_10px_rgba(122,16,35,0.15)]'
  return (
    <>
      <CornerDecor className="left-3 top-20 hidden sm:block">
        <div className={`${item} text-bone/70`}>
          <svg width="44" height="56" viewBox="0 0 44 56" fill="none">
            <path d="M22 4l8 10H14l8-10Z" fill="#7A1023" fillOpacity=".55" />
            <path d="M22 12l11 13H11l11-13Z" fill="#7A1023" fillOpacity=".45" />
            <path d="M22 22l14 16H8l14-16Z" fill="#7A1023" fillOpacity=".35" />
            <rect x="19" y="38" width="6" height="10" rx="1" fill="#F5F1E8" fillOpacity=".35" />
            <circle cx="22" cy="4" r="2" fill="#F5F1E8" fillOpacity=".8" />
          </svg>
        </div>
      </CornerDecor>
      <CornerDecor className="right-4 top-24 hidden md:block">
        <div className={`${item} text-bone/70`}>
          <svg width="38" height="42" viewBox="0 0 38 42" fill="none">
            <path d="M10 8h18v10c0 8-4 13-9 14-5-1-9-6-9-14V8Z" stroke="#F5F1E8" strokeOpacity=".55" />
            <path d="M10 14h18" stroke="#7A1023" strokeOpacity=".8" strokeWidth="2" />
            <path d="M19 8v24" stroke="#F5F1E8" strokeOpacity=".25" />
            <rect x="16" y="3" width="6" height="5" rx="1" fill="#7A1023" fillOpacity=".6" />
          </svg>
        </div>
      </CornerDecor>
      <CornerDecor className="bottom-24 left-3 sm:bottom-8 sm:left-6">
        <div className={`${item}`}>
          <svg width="54" height="34" viewBox="0 0 54 34" fill="none">
            <path d="M8 20c2-6 7-9 13-9 2 0 4 0 6 1l6-4 3 3-4 4c2 2 3 4 4 7h5l3 3h-8c-2 4-7 7-13 7-7 0-12-4-15-10l-3-2Z" stroke="#F5F1E8" strokeOpacity=".45" />
            <path d="M39 8l3-4 2 4-2 1-3-1Z" fill="#7A1023" fillOpacity=".7" />
            <circle cx="36" cy="16" r="1" fill="#F5F1E8" fillOpacity=".7" />
          </svg>
        </div>
      </CornerDecor>
      <CornerDecor className="bottom-28 right-3 sm:bottom-10 sm:right-24">
        <div className={`${item} flex items-center gap-3 text-[#F5F1E8]`}>
          <span className="text-sm opacity-60">✦</span>
          <span className="text-xs text-[#7A1023] opacity-80">●</span>
          <span className="text-base opacity-50">✶</span>
        </div>
      </CornerDecor>
      <CornerDecor className="left-1/2 top-3 -translate-x-1/2 hidden lg:block">
        <div className="pointer-events-none flex items-center gap-4 text-[#F5F1E8]/35">
          <span className="text-[10px]">✦</span>
          <span className="h-px w-16 bg-[#7A1023]/35" />
          <span className="text-xs">❄</span>
          <span className="h-px w-16 bg-[#7A1023]/35" />
          <span className="text-[10px]">✦</span>
        </div>
      </CornerDecor>
    </>
  )
}

function StringLights() {
  // Warm glowing string lights across top edge. Decorative only.
  const bulbs = [
    { x: 6, y: 18, c: '#F6D28A' },
    { x: 14, y: 24, c: '#E8B3B8' },
    { x: 22, y: 17, c: '#F5F1E8' },
    { x: 30, y: 25, c: '#D89AA0' },
    { x: 38, y: 18, c: '#F6D28A' },
    { x: 46, y: 24, c: '#F5F1E8' },
    { x: 54, y: 17, c: '#E8B3B8' },
    { x: 62, y: 25, c: '#F6D28A' },
    { x: 70, y: 18, c: '#F5F1E8' },
    { x: 78, y: 24, c: '#D89AA0' },
    { x: 86, y: 17, c: '#F6D28A' },
    { x: 94, y: 22, c: '#F5F1E8' },
  ]
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-[6] select-none">
      <svg className="h-10 w-full sm:h-12" viewBox="0 0 100 30" preserveAspectRatio="none">
        <path d="M0,6 C10,18 20,18 30,10 C40,2 50,2 60,10 C70,18 80,18 90,10 L100,14" fill="none" stroke="#F5F1E8" strokeOpacity="0.28" strokeWidth="0.35" />
        {bulbs.map((b, i) => (
          <g key={i}>
            <line x1={b.x} y1={b.y - 4} x2={b.x} y2={b.y - 1} stroke="#F5F1E8" strokeOpacity="0.35" strokeWidth="0.25" />
            <ellipse cx={b.x} cy={b.y} rx="1.1" ry="1.6" fill={b.c} fillOpacity="0.9" />
            <ellipse cx={b.x} cy={b.y} rx="2.2" ry="2.8" fill={b.c} fillOpacity="0.18" />
          </g>
        ))}
      </svg>
      <div className="absolute inset-x-0 top-0 h-8 bg-[radial-gradient(ellipse_at_top,rgba(246,210,138,0.10),transparent_65%)]" />
    </div>
  )
}

function PageDecorations() {
  // Landing/dashboard-only: warm lights + small trees. Subtle, behind content.
  return (
    <>
      <StringLights />
      <CornerDecor className="bottom-6 left-2 hidden sm:block">
        <svg width="52" height="70" viewBox="0 0 52 70" fill="none" className="opacity-60">
          <path d="M26 6l10 12H16L26 6Z" fill="#7A1023" fillOpacity=".35" />
          <path d="M26 15l13 15H13l13-15Z" fill="#7A1023" fillOpacity=".30" />
          <path d="M26 27l16 18H10l16-18Z" fill="#7A1023" fillOpacity=".25" />
          <rect x="22" y="45" width="8" height="12" rx="1" fill="#F5F1E8" fillOpacity=".20" />
          <circle cx="26" cy="6" r="2.2" fill="#F6D28A" fillOpacity=".85" />
          <circle cx="26" cy="6" r="4.5" fill="#F6D28A" fillOpacity=".15" />
          <circle cx="20" cy="28" r="1.2" fill="#F6D28A" fillOpacity=".55" />
          <circle cx="32" cy="34" r="1.2" fill="#F5F1E8" fillOpacity=".45" />
          <circle cx="24" cy="40" r="1.2" fill="#E8B3B8" fillOpacity=".45" />
        </svg>
      </CornerDecor>
      <CornerDecor className="bottom-6 right-2 hidden lg:block">
        <svg width="46" height="62" viewBox="0 0 52 70" fill="none" className="opacity-45">
          <path d="M26 6l10 12H16L26 6Z" fill="#7A1023" fillOpacity=".32" />
          <path d="M26 15l13 15H13l13-15Z" fill="#7A1023" fillOpacity=".26" />
          <path d="M26 27l16 18H10l16-18Z" fill="#7A1023" fillOpacity=".20" />
          <rect x="22" y="45" width="8" height="12" rx="1" fill="#F5F1E8" fillOpacity=".18" />
          <circle cx="26" cy="6" r="2.2" fill="#F6D28A" fillOpacity=".75" />
          <circle cx="31" cy="29" r="1.1" fill="#F6D28A" fillOpacity=".5" />
          <circle cx="21" cy="38" r="1.1" fill="#F5F1E8" fillOpacity=".4" />
        </svg>
      </CornerDecor>
    </>
  )
}

export default function ChristmasExperience() {
  const reducedMotion = useReducedMotion()
  const now = useNow(60_000)
  const active = isChristmasActive(now)
  const { pathname } = useLocation()
  const showDecorations = active && shouldShowChristmasDecorations(pathname)

  const audioRef = useRef(null)
  const controllerRef = useRef(null)
  const [audioState, setAudioState] = useState({
    available: true,
    unavailable: false,
    error: null,
    playing: false,
    muted: false,
    volume: CHRISTMAS_DEFAULT_VOLUME,
    userEnabled: false,
    hasStarted: false,
  })

  // Create audio + controller only when active.
  useEffect(() => {
    if (!active) return undefined
    const audio = new Audio(CHRISTMAS_AUDIO_SRC)
    audio.preload = 'none'
    audio.loop = true
    audio.volume = CHRISTMAS_DEFAULT_VOLUME
    const controller = createChristmasAudioController(audio, { defaultVolume: CHRISTMAS_DEFAULT_VOLUME })
    audioRef.current = audio
    controllerRef.current = controller

    const onError = () => {
      setAudioState(controller.markUnavailable('Music could not be loaded.'))
    }
    const onPause = () => setAudioState(controller.getState())
    const onPlay = () => setAudioState(controller.getState())
    audio.addEventListener('error', onError)
    audio.addEventListener('pause', onPause)
    audio.addEventListener('play', onPlay)

    return () => {
      audio.removeEventListener('error', onError)
      audio.removeEventListener('pause', onPause)
      audio.removeEventListener('play', onPlay)
      try { audio.pause() } catch { /* ignore */ }
      audio.src = ''
      audioRef.current = null
      controllerRef.current = null
    }
  }, [active])

  // Start music on the visitor's first genuine interaction (no forced autoplay).
  useEffect(() => {
    if (!active) return undefined
    let done = false
    const handler = async () => {
      if (done) return
      const controller = controllerRef.current
      if (!controller || !controller.getState().available) return
      // First genuine interaction: attempt playback once.
      done = true
      remove()
      const result = await controller.startFromInteraction()
      setAudioState(result)
    }
    const remove = () => {
      document.removeEventListener('pointerdown', handler)
      document.removeEventListener('keydown', handler)
      document.removeEventListener('touchstart', handler)
    }
    document.addEventListener('pointerdown', handler, { passive: true })
    document.addEventListener('keydown', handler)
    document.addEventListener('touchstart', handler, { passive: true })
    return remove
  }, [active])

  // Pause when tab hidden; resume only if user had enabled music.
  useEffect(() => {
    if (!active) return undefined
    const onVisibility = () => {
      const controller = controllerRef.current
      if (!controller) return
      const result = controller.handleVisibilityChange(document.hidden)
      if (result && typeof result.then === 'function') {
        result.then(setAudioState).catch(() => setAudioState(controller.getState()))
      } else {
        setAudioState(result)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [active])

  // When the window expires while mounted, ensure audio stops.
  useEffect(() => {
    if (active) return
    const audio = audioRef.current
    if (audio) {
      try { audio.pause() } catch { /* ignore */ }
    }
  }, [active])

  const showSnow = shouldShowSnow({ active, reducedMotion })

  if (!active) return null

  async function handleToggleMute() {
    const controller = controllerRef.current
    if (!controller) return
    const result = await controller.toggleMute()
    setAudioState(result)
  }

  return (
    <>
      {showSnow && <SnowCanvas reducedMotion={reducedMotion} />}
      <GlobalDecorations />
      {showDecorations && <PageDecorations />}

      <div className="pointer-events-none fixed bottom-4 right-4 z-40">
        <div className="pointer-events-auto flex items-center gap-2 border border-bone/20 bg-[#14100f]/90 px-2 py-2 text-bone shadow-[0_8px_24px_rgba(0,0,0,0.25)] backdrop-blur">
          <span aria-hidden="true" className="pl-1 text-sm text-[#7A1023]">❄</span>
          <button
            type="button"
            onClick={handleToggleMute}
            disabled={audioState.unavailable}
            aria-label={audioState.muted ? 'Unmute Christmas music' : 'Mute Christmas music'}
            aria-pressed={audioState.muted}
            className="inline-flex h-9 w-9 items-center justify-center border border-bone/20 text-bone/80 transition-colors hover:border-[#7A1023] hover:text-bone disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose"
            title={audioState.unavailable ? 'Music unavailable' : audioState.muted ? 'Unmute music' : 'Mute music'}
          >
            {audioState.muted ? (
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M4 9v6h3l4 3V6L7 9H4Z" /><path d="M15 9l4 4m0-4-4 4" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M4 9v6h3l4 3V6L7 9H4Z" /><path d="M16 9a3 3 0 010 6m2-8a6 6 0 010 10" />
              </svg>
            )}
          </button>
          <span className="pr-1 font-mono text-[10px] tracking-[0.08em] text-bone/55 uppercase">
            {audioState.unavailable ? 'No audio' : audioState.muted ? 'Muted' : 'Music'}
          </span>
        </div>
      </div>
    </>
  )
}
