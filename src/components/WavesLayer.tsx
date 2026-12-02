import { useEffect, useId, useRef, useState } from 'react'
import type { Room } from '../acoustics/geometry'
import type { SpeakerModel } from '../model/library'
import type { Listener } from '../model/listeners'
import type { PlacedSpeaker } from '../model/speakers'
import { arrivals, cycleLengthMs, ringsAt } from '../model/waves'

interface Props {
  room: Room
  speakers: readonly PlacedSpeaker[]
  listeners: readonly Listener[]
  models: readonly SpeakerModel[]
  /** When each speaker fires, in ms. */
  emit: ReadonlyMap<string, number>
  speedMps: number
  /** Real milliseconds per millisecond of sound: 100 means 100 times slower. */
  slowdown: number
  playing: boolean
  /** Change this number to start again from 0. */
  restartKey: number
}

/** Pause at the end of each run before starting again, in real ms. */
const HOLD_REAL_MS = 800
/** How long a listener lights up when a clap reaches them, in ms of sound. */
const FLASH_MS = 3

/**
 * Animated rings of sound, drawn inside the room's SVG (in metres). Keeps its
 * own clock so only this layer redraws each frame.
 */
export function WavesLayer({
  room,
  speakers,
  listeners,
  models,
  emit,
  speedMps,
  slowdown,
  playing,
  restartKey,
}: Props) {
  const [tMs, setTMs] = useState(0)
  const clipId = useId()
  const cycleMs = cycleLengthMs(room, emit, speedMps)
  const loopMs = cycleMs + HOLD_REAL_MS / slowdown

  // Keep the latest values for the animation loop without restarting it.
  const loop = useRef({ loopMs, slowdown })
  loop.current = { loopMs, slowdown }

  useEffect(() => setTMs(0), [restartKey])

  useEffect(() => {
    if (!playing) return
    let frame = 0
    let last = performance.now()
    const tick = (now: number) => {
      const realDt = Math.min(now - last, 100) // don't jump after the tab was hidden
      last = now
      setTMs((t) => {
        const next = t + realDt / loop.current.slowdown
        return next > loop.current.loopMs ? 0 : next
      })
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing])

  const { widthM, lengthM } = room
  const unit = Math.max(widthM, lengthM) / 40
  const toSvgY = (y: number) => lengthM - y
  const rings = ringsAt(tMs, speakers, models, emit, speedMps)
  const flashing = listeners.filter((l) =>
    arrivals(l, speakers, models, emit, speedMps).some(
      (a) => tMs >= a.arrivalMs && tMs - a.arrivalMs < FLASH_MS,
    ),
  )

  return (
    <g className="waves" pointerEvents="none">
      <clipPath id={clipId}>
        <rect x={0} y={0} width={widthM} height={lengthM} />
      </clipPath>
      <g clipPath={`url(#${clipId})`}>
        {rings.map((r) => {
          const labelX = r.speaker.x + r.radiusM * Math.SQRT1_2
          const labelY = toSvgY(r.speaker.y + r.radiusM * Math.SQRT1_2)
          return (
            <g key={r.speaker.id} className={`wave wave-${r.speaker.role}`}>
              <circle
                cx={r.speaker.x}
                cy={toSvgY(r.speaker.y)}
                r={r.radiusM}
                strokeWidth={unit * (0.04 + 0.3 * r.strength)}
                strokeOpacity={0.15 + 0.85 * r.strength}
              />
              {r.radiusM > 1.5 && (
                <text
                  x={labelX}
                  y={labelY}
                  fontSize={unit * 0.6}
                  strokeWidth={unit * 0.08}
                  className="wave-label"
                >
                  {r.speaker.label} {r.levelDb.toFixed(0)} dB
                </text>
              )}
            </g>
          )
        })}
      </g>
      {flashing.map((l) => (
        <circle
          key={l.id}
          className="wave-flash"
          cx={l.x}
          cy={toSvgY(l.y)}
          r={unit * 1.6}
          strokeWidth={unit * 0.2}
        />
      ))}
      <text className="wave-clock" x={0} y={-unit * 2.7} fontSize={unit * 0.7}>
        {`t = ${tMs > cycleMs ? cycleMs.toFixed(1) : tMs.toFixed(1)} ms after the signal (${slowdown}× slower)`}
      </text>
    </g>
  )
}
