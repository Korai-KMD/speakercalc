import { useRef, type PointerEvent } from 'react'
import { clampToRoom, type Point, type Room } from '../acoustics/geometry'
import type { SpeakerModel } from '../model/library'
import type { PlacedSpeaker } from '../model/speakers'

interface Props {
  room: Room
  speakers: readonly PlacedSpeaker[]
  models: readonly SpeakerModel[]
  selectedId: string | null
  onSelect: (id: string | null) => void
  onMove: (id: string, position: Point) => void
}

/**
 * Top-down drawing of the room. The SVG works in metres, so the maths never
 * sees pixels. Room y runs up from the bottom wall; SVG y runs down, so
 * svgY = lengthM - y. That flip happens only in this file.
 */
export function RoomView({ room, speakers, models, selectedId, onSelect, onMove }: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const draggingId = useRef<string | null>(null)

  const { widthM, lengthM } = room
  // Everything drawn on top (labels, speaker symbols) scales with the room.
  const unit = Math.max(widthM, lengthM) / 40
  const margin = unit * 4
  const gridStepM = Math.max(widthM, lengthM) > 60 ? 5 : Math.max(widthM, lengthM) > 30 ? 2 : 1
  const toSvgY = (y: number) => lengthM - y

  /** Pointer position in room metres. */
  function pointerToRoom(e: PointerEvent): Point | null {
    const svg = svgRef.current
    const ctm = svg?.getScreenCTM()
    if (!svg || !ctm) return null
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
    return { x: p.x, y: lengthM - p.y }
  }

  function startDrag(e: PointerEvent<SVGGElement>, id: string) {
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    draggingId.current = id
    onSelect(id)
  }

  function drag(e: PointerEvent<SVGGElement>) {
    if (!draggingId.current) return
    const p = pointerToRoom(e)
    if (p) onMove(draggingId.current, clampToRoom(p, room))
  }

  function endDrag() {
    draggingId.current = null
  }

  const gridLines = []
  for (let x = gridStepM; x < widthM; x += gridStepM) {
    gridLines.push(<line key={`x${x}`} x1={x} y1={0} x2={x} y2={lengthM} />)
  }
  for (let y = gridStepM; y < lengthM; y += gridStepM) {
    gridLines.push(<line key={`y${y}`} x1={0} y1={toSvgY(y)} x2={widthM} y2={toSvgY(y)} />)
  }

  const size = unit * 1.2
  return (
    <figure className="room-figure">
      <svg
        ref={svgRef}
        className="room-svg"
        viewBox={`${-margin} ${-margin} ${widthM + margin * 2} ${lengthM + margin * 2}`}
        role="img"
        aria-label={`Room ${widthM} m wide and ${lengthM} m long, with ${speakers.length} speakers`}
        onPointerDown={() => onSelect(null)}
      >
        <rect className="room-floor" x={0} y={0} width={widthM} height={lengthM} />
        <g className="room-grid" strokeWidth={unit * 0.04}>
          {gridLines}
        </g>
        <rect
          className="room-wall"
          x={0}
          y={0}
          width={widthM}
          height={lengthM}
          strokeWidth={unit * 0.15}
        />

        <text className="room-dimension" x={widthM / 2} y={-unit * 1.2} fontSize={unit}>
          {widthM} m
        </text>
        <text
          className="room-dimension"
          x={-unit * 1.2}
          y={lengthM / 2}
          fontSize={unit}
          transform={`rotate(-90 ${-unit * 1.2} ${lengthM / 2})`}
        >
          {lengthM} m
        </text>
        <text className="room-origin" x={0} y={lengthM + unit * 1.5} fontSize={unit * 0.7}>
          (0, 0)
        </text>
        <text
          className="room-grid-note"
          x={widthM}
          y={lengthM + unit * 1.5}
          fontSize={unit * 0.7}
          textAnchor="end"
        >
          Grid: {gridStepM} m
        </text>

        {speakers.map((s) => {
          const selected = s.id === selectedId
          const model = models.find((m) => m.id === s.modelId)
          return (
            <g
              key={s.id}
              className={`speaker speaker-${s.role}${selected ? ' is-selected' : ''}`}
              transform={`translate(${s.x} ${toSvgY(s.y)})`}
              onPointerDown={(e) => startDrag(e, s.id)}
              onPointerMove={drag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              <title>{`${s.label} (${s.role}), ${s.x.toFixed(2)} m across, ${s.y.toFixed(2)} m along`}</title>
              {selected && (
                <rect
                  className="speaker-selection"
                  x={-size}
                  y={-size}
                  width={size * 2}
                  height={size * 2}
                  strokeWidth={unit * 0.12}
                  strokeDasharray={`${unit * 0.3} ${unit * 0.2}`}
                />
              )}
              {/* Main = solid square, delay = diamond: tell apart in black and white too. */}
              <rect
                className="speaker-symbol"
                x={-size / 2}
                y={-size / 2}
                width={size}
                height={size}
                transform={s.role === 'delay' ? 'rotate(45)' : undefined}
              />
              {/* Bigger invisible target so speakers are easy to grab. */}
              <circle className="speaker-hit" r={size * 1.2} />
              <text className="speaker-label" y={-size * 1.6} fontSize={unit * 0.9}>
                {s.label}
              </text>
              <text className="speaker-detail" y={-size * 0.85} fontSize={unit * 0.6}>
                {model?.model ?? 'Unknown model'}, {Math.round(s.powerW)} W
              </text>
            </g>
          )
        })}
      </svg>
    </figure>
  )
}
