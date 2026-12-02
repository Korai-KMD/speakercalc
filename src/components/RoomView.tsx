import { useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { clampToRoom, distance3d, type Point, type Room } from '../acoustics/geometry'
import { bandIndex, levelAt, type LevelMap } from '../model/levelMap'
import type { SpeakerModel } from '../model/library'
import { linkedMain } from '../model/links'
import type { Listener } from '../model/listeners'
import type { RoomObject } from '../model/objects'
import { blockSize, type SeatBlock, type SeatLevel } from '../model/seats'
import type { PlacedSpeaker } from '../model/speakers'

export type ItemKind = 'speaker' | 'listener' | 'object' | 'seats'
export interface Selection {
  kind: ItemKind
  id: string
}

interface Props {
  room: Room
  speakers: readonly PlacedSpeaker[]
  listeners: readonly Listener[]
  objects: readonly RoomObject[]
  seatBlocks?: readonly SeatBlock[]
  /** The level at every seat, by block id. */
  seatLevels?: ReadonlyMap<string, readonly SeatLevel[]>
  /** The level each person hears, by person id (null if it can't be worked out). */
  personLevels?: ReadonlyMap<string, number | null>
  models: readonly SpeakerModel[]
  selection: Selection | null
  /** The listener whose lines to each speaker are drawn. */
  activeListenerId: string | null
  /** When given, the room floor is shaded by level. */
  levelMap?: LevelMap | null
  /** Extra drawing in room metres (e.g. sound waves), above the floor and below the speakers. */
  overlay?: ReactNode
  /** Double-clicking a delay speaker auto-aligns it. */
  onAutoAlign?: (speakerId: string) => void
  onSelect: (selection: Selection | null) => void
  onMove: (kind: ItemKind, id: string, position: Point) => void
}

/** "94.3 dB", or a dash when the level can't be worked out. */
export function levelText(levelDb: number | null | undefined): string {
  return levelDb == null ? '— dB' : `${levelDb.toFixed(1)} dB`
}

/**
 * The short label above a person in the room: just the level in whole dB
 * ("94"), so a full room stays readable. The name, exact level and ear
 * height show when you point at them or select them.
 */
export function shortLevelText(levelDb: number | null | undefined): string {
  return levelDb == null ? '—' : String(Math.round(levelDb))
}

/**
 * Top-down drawing of the room. The SVG works in metres, so the maths never
 * sees pixels. Room y runs up from the bottom wall; SVG y runs down, so
 * svgY = lengthM - y. That flip happens only in this file.
 */
export function RoomView({
  room,
  speakers,
  listeners,
  objects,
  seatBlocks = [],
  seatLevels,
  personLevels,
  models,
  selection,
  activeListenerId,
  levelMap = null,
  overlay = null,
  onAutoAlign,
  onSelect,
  onMove,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  // What is being dragged, and where it was grabbed relative to its centre.
  const dragging = useRef<(Selection & { grab: Point }) | null>(null)
  const [pointer, setPointer] = useState<Point | null>(null)

  const { widthM, lengthM } = room
  // Everything drawn on top (labels, symbols) scales with the room.
  const unit = Math.max(widthM, lengthM) / 40
  const margin = unit * 4
  const gridStepM = Math.max(widthM, lengthM) > 60 ? 5 : Math.max(widthM, lengthM) > 30 ? 2 : 1
  const toSvgY = (y: number) => lengthM - y
  const size = unit * 1.2

  /** Pointer position in room metres. */
  function pointerToRoom(e: PointerEvent): Point | null {
    const ctm = svgRef.current?.getScreenCTM()
    if (!ctm) return null
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
    return { x: p.x, y: lengthM - p.y }
  }

  /** Drag handlers. The item keeps the spot where it was grabbed under the pointer. */
  function dragHandlers(kind: ItemKind, id: string, at: Point) {
    return {
      onPointerDown: (e: PointerEvent<SVGGElement>) => {
        e.stopPropagation()
        e.currentTarget.setPointerCapture(e.pointerId)
        const p = pointerToRoom(e)
        const grab = p ? { x: at.x - p.x, y: at.y - p.y } : { x: 0, y: 0 }
        dragging.current = { kind, id, grab }
        onSelect({ kind, id })
      },
      onPointerMove: (e: PointerEvent<SVGGElement>) => {
        const d = dragging.current
        if (!d) return
        const p = pointerToRoom(e)
        if (p) onMove(d.kind, d.id, clampToRoom({ x: p.x + d.grab.x, y: p.y + d.grab.y }, room))
      },
      onPointerUp: () => {
        dragging.current = null
      },
      onPointerCancel: () => {
        dragging.current = null
      },
    }
  }

  const isSelected = (kind: ItemKind, id: string) => selection?.kind === kind && selection.id === id

  const gridLines = []
  for (let x = gridStepM; x < widthM; x += gridStepM) {
    gridLines.push(<line key={`x${x}`} x1={x} y1={0} x2={x} y2={lengthM} />)
  }
  for (let y = gridStepM; y < lengthM; y += gridStepM) {
    gridLines.push(<line key={`y${y}`} x1={0} y1={toSvgY(y)} x2={widthM} y2={toSvgY(y)} />)
  }

  const activeListener = listeners.find((l) => l.id === activeListenerId)

  return (
    <figure className="room-figure">
      <svg
        ref={svgRef}
        className="room-svg"
        viewBox={`${-margin} ${-margin} ${widthM + margin * 2} ${lengthM + margin * 2}`}
        role="img"
        aria-label={`Room ${widthM} m wide and ${lengthM} m long, with ${speakers.length} speakers and ${listeners.length} people`}
        onPointerDown={() => onSelect(null)}
        onPointerMove={(e) => {
          if (!levelMap) return
          const p = pointerToRoom(e)
          const inside = p && p.x >= 0 && p.y >= 0 && p.x <= widthM && p.y <= lengthM
          setPointer(inside ? p : null)
        }}
        onPointerLeave={() => setPointer(null)}
      >
        <rect className="room-floor" x={0} y={0} width={widthM} height={lengthM} />
        {levelMap && (
          <g className="level-map" shapeRendering="crispEdges">
            {levelMap.levels.map((level, i) => {
              if (level === null) return null
              const col = i % levelMap.cols
              const row = Math.floor(i / levelMap.cols)
              const x = col * levelMap.cellM
              const y = row * levelMap.cellM
              const w = Math.min(levelMap.cellM, widthM - x)
              const h = Math.min(levelMap.cellM, lengthM - y)
              return (
                <rect
                  key={i}
                  className={`band-${bandIndex(level)}`}
                  x={x}
                  y={toSvgY(y + h)}
                  width={w}
                  height={h}
                />
              )
            })}
          </g>
        )}
        <g className="room-grid" strokeWidth={unit * 0.04}>
          {gridLines}
        </g>
        {/* Objects are drawn only: they do not block sound. */}
        {objects.map((o) => {
          const selected = isSelected('object', o.id)
          return (
            <g
              key={o.id}
              className={`room-object${selected ? ' is-selected' : ''}`}
              {...dragHandlers('object', o.id, o)}
            >
              <title>{`${o.label}, ${o.widthM} m × ${o.lengthM} m`}</title>
              <rect
                x={o.x - o.widthM / 2}
                y={toSvgY(o.y + o.lengthM / 2)}
                width={o.widthM}
                height={o.lengthM}
                strokeWidth={unit * (selected ? 0.15 : 0.06)}
                strokeDasharray={selected ? `${unit * 0.3} ${unit * 0.2}` : undefined}
              />
              <text
                className="object-label"
                x={o.x}
                y={toSvgY(o.y)}
                fontSize={Math.min(unit * 0.9, o.lengthM * 0.6)}
              >
                {o.label}
              </text>
            </g>
          )
        })}
        {/* Seats: each chair is coloured by the level there. Drawn only: they do not block sound. */}
        {seatBlocks.map((b) => {
          const selected = isSelected('seats', b.id)
          const { widthM: bw, lengthM: bl } = blockSize(b)
          const chairW = b.seatSpacingM * 0.8
          const chairL = Math.min(b.rowSpacingM * 0.6, chairW)
          return (
            <g
              key={b.id}
              className={`seat-block${selected ? ' is-selected' : ''}`}
              {...dragHandlers('seats', b.id, b)}
            >
              <rect
                className="seat-block-outline"
                x={b.x - bw / 2}
                y={toSvgY(b.y + bl / 2)}
                width={bw}
                height={bl}
                strokeWidth={unit * (selected ? 0.12 : 0.05)}
                strokeDasharray={`${unit * 0.3} ${unit * 0.2}`}
              />
              {(seatLevels?.get(b.id) ?? []).map(({ seat, levelDb }) => (
                <rect
                  key={seat.id}
                  className={levelDb === null ? 'seat-chair' : `seat-chair band-${bandIndex(levelDb)}`}
                  x={seat.x - chairW / 2}
                  y={toSvgY(seat.y + chairL / 2)}
                  width={chairW}
                  height={chairL}
                  rx={chairW * 0.15}
                  strokeWidth={unit * 0.03}
                >
                  <title>{`${b.label}, ${seat.label}: ${levelDb === null ? 'no level' : `${levelDb.toFixed(1)} dB`}`}</title>
                </rect>
              ))}
              <text
                className="object-label"
                x={b.x}
                y={toSvgY(b.y + bl / 2) - unit * 0.6}
                fontSize={unit * 0.7}
              >
                {b.label}
              </text>
            </g>
          )
        })}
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

        {/* Lines from the active listener to every speaker that is on, with the distance through the air. */}
        {activeListener && (
          <g className="sight-lines">
            {speakers.map((s) => {
              if (s.muted) return null
              const dM = distance3d(activeListener, s)
              const midX = (s.x + activeListener.x) / 2
              const midY = toSvgY((s.y + activeListener.y) / 2)
              return (
                <g key={s.id}>
                  <line
                    x1={activeListener.x}
                    y1={toSvgY(activeListener.y)}
                    x2={s.x}
                    y2={toSvgY(s.y)}
                    strokeWidth={unit * 0.06}
                    strokeDasharray={`${unit * 0.4} ${unit * 0.25}`}
                  />
                  <text x={midX} y={midY - unit * 0.3} fontSize={unit * 0.6}>
                    {dM.toFixed(2)} m
                  </text>
                </g>
              )
            })}
          </g>
        )}

        {/* Dashed line from each linked delay speaker to its main speaker. */}
        <g className="link-lines">
          {speakers.map((s) => {
            const main = linkedMain(s, speakers)
            if (!main) return null
            return (
              <line
                key={s.id}
                x1={main.x}
                y1={toSvgY(main.y)}
                x2={s.x}
                y2={toSvgY(s.y)}
                strokeWidth={unit * 0.1}
                strokeDasharray={`${unit * 0.15} ${unit * 0.3}`}
              />
            )
          })}
        </g>

        {overlay}

        {speakers.map((s) => {
          const selected = isSelected('speaker', s.id)
          const model = models.find((m) => m.id === s.modelId)
          return (
            <g
              key={s.id}
              className={`speaker speaker-${s.role}${selected ? ' is-selected' : ''}${s.muted ? ' is-muted' : ''}`}
              transform={`translate(${s.x} ${toSvgY(s.y)})`}
              {...dragHandlers('speaker', s.id, s)}
              onDoubleClick={
                s.role === 'delay' && onAutoAlign ? () => onAutoAlign(s.id) : undefined
              }
            >
              <title>{`${s.label} (${s.role}${s.muted ? ', muted' : ''}), ${s.x.toFixed(2)} m across, ${s.y.toFixed(2)} m along, ${s.z.toFixed(2)} m up`}</title>
              {selected && (
                <rect
                  className="item-selection"
                  x={-size}
                  y={-size}
                  width={size * 2}
                  height={size * 2}
                  strokeWidth={unit * 0.12}
                  strokeDasharray={`${unit * 0.3} ${unit * 0.2}`}
                />
              )}
              {/* Main = square, delay = diamond: tell apart in black and white too. */}
              <rect
                className="speaker-symbol"
                x={-size / 2}
                y={-size / 2}
                width={size}
                height={size}
                transform={s.role === 'delay' ? 'rotate(45)' : undefined}
              />
              {/* Muted: a cross over the symbol, so it shows in black and white too. */}
              {s.muted && (
                <g className="muted-cross" strokeWidth={unit * 0.15}>
                  <line x1={-size * 0.7} y1={-size * 0.7} x2={size * 0.7} y2={size * 0.7} />
                  <line x1={-size * 0.7} y1={size * 0.7} x2={size * 0.7} y2={-size * 0.7} />
                </g>
              )}
              {/* Bigger invisible target so speakers are easy to grab. */}
              <circle className="hit-area" r={size * 1.2} />
              <text className="item-label" y={-size * 1.6} fontSize={unit * 0.9}>
                {s.label} · {s.z.toFixed(1)} m up
              </text>
              <text className="item-detail" y={-size * 0.85} fontSize={unit * 0.6}>
                {s.muted ? 'Muted' : `${model?.model ?? 'Unknown model'}, ${Math.round(s.powerW)} W`}
              </text>
            </g>
          )
        })}

        {listeners.map((l) => {
          const selected = isSelected('listener', l.id)
          const active = l.id === activeListenerId
          return (
            <g
              key={l.id}
              className={`listener${active ? ' is-active' : ''}`}
              transform={`translate(${l.x} ${toSvgY(l.y)})`}
              {...dragHandlers('listener', l.id, l)}
            >
              <title>{`${l.label} (person), ${l.x.toFixed(2)} m across, ${l.y.toFixed(2)} m along, ears ${l.z.toFixed(2)} m up, hears ${levelText(personLevels?.get(l.id))}`}</title>
              {selected && (
                <circle
                  className="item-selection"
                  r={size * 1.1}
                  strokeWidth={unit * 0.12}
                  strokeDasharray={`${unit * 0.3} ${unit * 0.2}`}
                />
              )}
              {/* The disc behind the person is coloured by the level they hear (same bands as the map). */}
              {(() => {
                const level = personLevels?.get(l.id)
                return (
                  <circle
                    className={level == null ? 'person-level' : `person-level band-${bandIndex(level)}`}
                    r={size * 0.95}
                  />
                )
              })()}
              {/* A person seen from above: shoulders and a head. Round, so it differs from the speaker shapes. */}
              <ellipse
                className="listener-symbol"
                rx={size * 0.6}
                ry={size * 0.32}
                strokeWidth={unit * 0.12}
              />
              <circle className="listener-symbol person-head" r={size * 0.27} strokeWidth={unit * 0.1} />
              <circle className="hit-area" r={size * 1.2} />
              {selected ? (
                <>
                  <text className="item-label" y={size * 2} fontSize={unit * 0.9}>
                    {l.label} · {levelText(personLevels?.get(l.id))}
                  </text>
                  <text className="item-detail" y={size * 2.8} fontSize={unit * 0.6}>
                    ears {l.z.toFixed(1)} m
                  </text>
                </>
              ) : (
                <text className="item-label" y={size * 1.85} fontSize={unit * 0.75}>
                  {shortLevelText(personLevels?.get(l.id))}
                </text>
              )}
            </g>
          )
        })}
      </svg>
      {levelMap && (
        <figcaption className="map-readout" aria-live="polite">
          {pointer
            ? (() => {
                const level = levelAt(levelMap, pointer.x, pointer.y)
                return `At ${pointer.x.toFixed(2)} m across, ${pointer.y.toFixed(2)} m along: ${
                  level === null ? 'no level (add a speaker)' : `${level.toFixed(1)} dB`
                }`
              })()
            : 'Point at the room to read the level there.'}
        </figcaption>
      )}
    </figure>
  )
}
