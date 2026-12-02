import { useContext, useId } from 'react'
import type { SpeakerModel } from '../model/library'
import type { Listener } from '../model/listeners'
import type { PlacedSpeaker } from '../model/speakers'
import { flashingAt, ringsAt } from '../model/waves'
import { RoomScaleContext } from './roomScale'
import { clockText, useWaveClock, type WaveClockSettings } from './useWaveClock'

/** Everything needed to draw the sound waves, in the flat view or in 3D. */
export interface WavesProps extends WaveClockSettings {
  /** The speakers that are on (muted ones send no clap). */
  speakers: readonly PlacedSpeaker[]
  listeners: readonly Listener[]
  models: readonly SpeakerModel[]
}

/**
 * Animated rings of sound, drawn inside the room's SVG (in metres). Keeps its
 * own clock so only this layer redraws each frame.
 */
export function WavesLayer(props: WavesProps) {
  const { room, speakers, listeners, models, emit, speedMps, slowdown } = props
  const { tMs, cycleMs } = useWaveClock(props)
  const clipId = useId()
  const scale = useContext(RoomScaleContext)

  const { widthM, lengthM } = room
  // Same size unit as the room drawing, so rings stay thin when you zoom in.
  const unit = scale?.unit ?? Math.max(widthM, lengthM) / 40
  // The clock sits in the top-left corner of whatever part of the room is on screen.
  const clockX = scale ? scale.visible.x + unit * 0.5 : 0
  const clockY = scale ? scale.visible.y + unit * 1.2 : -unit * 2.7
  const toSvgY = (y: number) => lengthM - y
  const rings = ringsAt(tMs, speakers, models, emit, speedMps)
  const flashing = flashingAt(tMs, listeners, speakers, models, emit, speedMps).map((f) => f.listener)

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
      <text className="wave-clock" x={clockX} y={clockY} fontSize={unit * 0.7}>
        {clockText(tMs, cycleMs, slowdown)}
      </text>
    </g>
  )
}
