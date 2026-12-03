import { Maximize, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { clampToRoom, distance3d, type Point, type Room } from '../acoustics/geometry'
import { bandIndex, levelAt, type LevelMap } from '../model/levelMap'
import type { SpeakerModel } from '../model/library'
import { linkedMain } from '../model/links'
import type { Listener } from '../model/listeners'
import type { RoomObject } from '../model/objects'
import { blockSize, type SeatBlock, type SeatLevel } from '../model/seats'
import type { PlacedSpeaker } from '../model/speakers'
import { gridStepM as gridStepFor } from '../model/grid'
import { labelsThatFit, type LabelBox } from '../model/labels'
import { fitView, onlyRoomVisible, panBy, viewBox, zoomAt, type Box, type View } from '../model/zoom'
import { RoomScaleContext } from './roomScale'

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
  /** Scroll to zoom and drag the floor to pan. Off for the printed sheet. */
  zoomable?: boolean
  /** Hide the level numbers above people's heads (Q key); the selected person's label stays. */
  hidePeopleNumbers?: boolean
  /** Grid lock is on (L key): items land on grid points. Shown on the grid note. */
  gridLocked?: boolean
}

/** What each speaker role is called on screen. */
const ROLE_NAMES = { main: 'main', delay: 'delay', foldback: 'foldback monitor' } as const

/** One click of the zoom buttons. */
const ZOOM_STEP = 1.5
/** A press that moves less than this (pixels) is a click on the floor, not a pan. */
const PAN_SLOP_PX = 4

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
  zoomable = true,
  hidePeopleNumbers = false,
  gridLocked = false,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  // What is being dragged, and where it was grabbed relative to its centre.
  const dragging = useRef<(Selection & { grab: Point }) | null>(null)
  const [pointer, setPointer] = useState<Point | null>(null)

  const { widthM, lengthM } = room
  // Everything drawn on top (labels, symbols) scales with the room …
  const baseUnit = Math.max(widthM, lengthM) / 40
  const margin = baseUnit * 4
  const full: Box = { x: -margin, y: -margin, width: widthM + margin * 2, height: lengthM + margin * 2 }
  const [view, setView] = useState<View>(() => fitView(full))
  const shown = zoomable ? viewBox(full, view) : full
  const zoom = full.width / shown.width
  // … and shrinks as you zoom in, so symbols and text stay the same size on screen
  // while the room spreads out (which leaves room for more labels).
  const unit = baseUnit / zoom
  const panning = useRef<{ clientX: number; clientY: number; from: View; moved: boolean } | null>(null)
  const gridStepM = gridStepFor(room)
  const toSvgY = (y: number) => lengthM - y
  const size = unit * 1.2

  /** Pointer position in drawing (SVG) units, before the y flip. */
  function pointerToSvg(e: { clientX: number; clientY: number }): Point | null {
    const ctm = svgRef.current?.getScreenCTM()
    if (!ctm) return null
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
    return { x: p.x, y: p.y }
  }

  // Scroll to zoom around the pointer. Added by hand so the page doesn't scroll as well.
  const latest = useRef({ full, view, zoomable })
  useEffect(() => {
    latest.current = { full, view, zoomable }
  })
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const onWheel = (e: WheelEvent) => {
      if (!latest.current.zoomable) return
      e.preventDefault()
      const p = pointerToSvg(e)
      if (!p) return
      const factor = Math.exp(-e.deltaY * 0.0015)
      setView(zoomAt(latest.current.full, latest.current.view, factor, p))
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [])

  /** Zoom with the buttons, around the middle of what is on screen. */
  function zoomBy(factor: number) {
    setView((v) => zoomAt(full, v, factor, { x: shown.x + shown.width / 2, y: shown.y + shown.height / 2 }))
  }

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

  // Level numbers above people show only once you've zoomed in so the screen is all room
  // (on the printed sheet they always show). The selected person's label always shows.
  // Pressing Q hides them all (on screen only).
  const numbersOn = !hidePeopleNumbers && (!zoomable || onlyRoomVisible(shown, room))
  // Even then, only labels with space to spare are drawn, so they never pile up. The
  // selected person goes first, then the active one, then everyone else.
  const labelFont = unit * 0.75
  const rank = (l: Listener) => (isSelected('listener', l.id) ? 0 : l.id === activeListenerId ? 1 : 2)
  const labelBoxes: LabelBox[] = [...listeners]
    .filter((l) => numbersOn || isSelected('listener', l.id))
    .sort((a, b) => rank(a) - rank(b))
    .map((l) => {
      const full = isSelected('listener', l.id)
      const text = full ? `${l.label} · ${levelText(personLevels?.get(l.id))}` : shortLevelText(personLevels?.get(l.id))
      const font = full ? unit * 0.9 : labelFont
      const lines = full ? 2 : 1
      return {
        id: l.id,
        x: l.x,
        y: toSvgY(l.y) + size * 1.85 + (lines - 1) * font * 0.45 - font * 0.35,
        width: text.length * font * 0.6 + unit * 0.2,
        height: font * 1.15 * lines,
      }
    })
  const labelled = labelsThatFit(labelBoxes)
  const hiddenLabels = listeners.length - labelled.size

  return (
    <figure className="room-figure">
      <svg
        ref={svgRef}
        className={`room-svg${zoomable && zoom > 1 ? ' can-pan' : ''}`}
        viewBox={`${shown.x} ${shown.y} ${shown.width} ${shown.height}`}
        role="img"
        aria-label={`Room ${widthM} m wide and ${lengthM} m long, with ${speakers.length} speakers and ${listeners.length} people`}
        onPointerDown={(e) => {
          // Pressing the floor: a click clears the selection; a drag pans (when zoomed in).
          e.currentTarget.setPointerCapture(e.pointerId)
          panning.current = { clientX: e.clientX, clientY: e.clientY, from: view, moved: false }
        }}
        onPointerUp={() => {
          if (panning.current && !panning.current.moved) onSelect(null)
          panning.current = null
        }}
        onPointerCancel={() => {
          panning.current = null
        }}
        onPointerMove={(e) => {
          const pan = panning.current
          if (pan) {
            const dxPx = e.clientX - pan.clientX
            const dyPx = e.clientY - pan.clientY
            if (Math.hypot(dxPx, dyPx) > PAN_SLOP_PX) pan.moved = true
            const pxPerUnit = svgRef.current?.getScreenCTM()?.a
            if (pan.moved && zoomable && pxPerUnit) {
              setView(panBy(full, pan.from, dxPx / pxPerUnit, dyPx / pxPerUnit))
            }
            return
          }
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
        <g className={`room-grid${gridLocked ? ' locked' : ''}`} strokeWidth={unit * 0.04}>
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
          Grid: {gridStepM} m{gridLocked && ' · locked (L)'}
        </text>

        {/* Lines from the active listener to every speaker that is on, with the distance through the air. */}
        {activeListener && (
          <g className="sight-lines">
            {speakers.map((s) => {
              if (s.muted || s.role === 'foldback') return null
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

        <RoomScaleContext value={{ unit, visible: shown }}>{overlay}</RoomScaleContext>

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
              <title>{`${s.label} (${ROLE_NAMES[s.role]}${s.mount === 'hung' && s.role !== 'foldback' ? ', hung' : ''}${s.muted ? ', muted' : ''}), ${s.x.toFixed(2)} m across, ${s.y.toFixed(2)} m along, ${s.z.toFixed(2)} m up`}</title>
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
              {/* Main = square, delay = diamond, foldback = wedge pointing back at the stage:
                  tell apart in black and white too. */}
              {s.role === 'foldback' ? (
                <polygon
                  className="speaker-symbol"
                  points={`${-size * 0.65},${-size * 0.4} ${size * 0.65},${-size * 0.4} 0,${size * 0.5}`}
                />
              ) : (
                <rect
                  className="speaker-symbol"
                  x={-size / 2}
                  y={-size / 2}
                  width={size}
                  height={size}
                  transform={s.role === 'delay' ? 'rotate(45)' : undefined}
                />
              )}
              {/* Hung from the ceiling: a dashed ring around it (the rigging, seen from above). */}
              {s.mount === 'hung' && s.role !== 'foldback' && (
                <circle
                  className="hung-ring"
                  r={size * 0.95}
                  strokeWidth={unit * 0.08}
                  strokeDasharray={`${unit * 0.2} ${unit * 0.15}`}
                />
              )}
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
                {s.label} · {s.z.toFixed(1)} m up{s.mount === 'hung' && s.role !== 'foldback' ? ' · hung' : ''}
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
              ) : labelled.has(l.id) ? (
                <text className="item-label" y={size * 1.85} fontSize={labelFont}>
                  {shortLevelText(personLevels?.get(l.id))}
                </text>
              ) : null}
            </g>
          )
        })}
      </svg>
      {zoomable && (
        <div className="zoom-controls screen-only">
          <button
            type="button"
            className="button small"
            onClick={() => zoomBy(ZOOM_STEP)}
            disabled={zoom >= 20}
            aria-label="Zoom in"
            title="Zoom in (or scroll)"
          >
            <ZoomIn size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="button small"
            onClick={() => zoomBy(1 / ZOOM_STEP)}
            disabled={zoom <= 1}
            aria-label="Zoom out"
            title="Zoom out (or scroll)"
          >
            <ZoomOut size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="button small"
            onClick={() => setView(fitView(full))}
            disabled={zoom <= 1}
            aria-label="Show the whole room"
            title="Show the whole room"
          >
            <Maximize size={14} aria-hidden="true" />
          </button>
          <span className="zoom-level" aria-live="polite">
            {Math.round(zoom * 100)}%
          </span>
        </div>
      )}
      {zoomable && (
        <p className="hint screen-only zoom-hint">
          Scroll to zoom, drag the floor to move around.
          {listeners.length > 0 &&
            hidePeopleNumbers &&
            ' The dB numbers above people are hidden: press Q to show them.'}
          {listeners.length > 0 &&
            !hidePeopleNumbers &&
            !numbersOn &&
            ' Zoom in until the walls are off the screen to see the dB numbers above people (or point at a person).'}
          {numbersOn &&
            hiddenLabels > 0 &&
            ` ${hiddenLabels} ${hiddenLabels === 1 ? 'level label is' : 'level labels are'} hidden to avoid overlapping: zoom in to see more, or point at a person.`}
        </p>
      )}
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
