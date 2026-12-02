import { Trash2 } from 'lucide-react'
import { useId } from 'react'
import type { Room } from '../acoustics/geometry'
import {
  MAX_ROWS,
  MAX_SEATS_PER_ROW,
  quietestAndLoudest,
  SEAT_EAR_HEIGHT_M,
  type SeatBlock,
  type SeatLevel,
} from '../model/seats'
import { NumberField } from './NumberField'

interface Props {
  block: SeatBlock
  levels: readonly SeatLevel[]
  room: Room
  onChange: (changes: Partial<SeatBlock>) => void
  onDelete: () => void
}

/** Settings for the selected block of seats, with its quietest and loudest seat. */
export function SeatsPanel({ block, levels, room, onChange, onDelete }: Props) {
  const nameId = useId()
  const ends = quietestAndLoudest(levels)
  return (
    <section className="panel">
      <h2>Selected: {block.label || 'seats'}</h2>
      <div className="field">
        <label htmlFor={nameId}>Name</label>
        <input
          id={nameId}
          type="text"
          maxLength={40}
          value={block.label}
          onChange={(e) => onChange({ label: e.target.value })}
        />
      </div>

      <div className="seat-summary">
        <p>
          <strong>{levels.length} seats.</strong> Levels at seated ear height ({SEAT_EAR_HEIGHT_M} m).
        </p>
        {ends ? (
          <ul>
            <li>
              Loudest: {ends.loudest.seat.label}, <strong>{ends.loudest.levelDb?.toFixed(1)} dB</strong>
            </li>
            <li>
              Quietest: {ends.quietest.seat.label},{' '}
              <strong>{ends.quietest.levelDb?.toFixed(1)} dB</strong>
            </li>
            <li>
              Difference:{' '}
              {((ends.loudest.levelDb as number) - (ends.quietest.levelDb as number)).toFixed(1)} dB
            </li>
          </ul>
        ) : (
          <p className="hint">Add a speaker to see the level at each seat.</p>
        )}
      </div>

      <div className="field-row">
        <NumberField
          label="Rows"
          value={block.rows}
          min={1}
          max={MAX_ROWS}
          decimals={0}
          onChange={(rows) => onChange({ rows: Math.round(rows) })}
        />
        <NumberField
          label="Seats per row"
          value={block.seatsPerRow}
          min={1}
          max={MAX_SEATS_PER_ROW}
          decimals={0}
          onChange={(seatsPerRow) => onChange({ seatsPerRow: Math.round(seatsPerRow) })}
        />
      </div>
      <div className="field-row">
        <NumberField
          label="Seat spacing (m)"
          value={block.seatSpacingM}
          min={0.3}
          max={2}
          step={0.05}
          onChange={(seatSpacingM) => onChange({ seatSpacingM })}
        />
        <NumberField
          label="Row spacing (m)"
          value={block.rowSpacingM}
          min={0.5}
          max={3}
          step={0.05}
          onChange={(rowSpacingM) => onChange({ rowSpacingM })}
        />
      </div>
      <div className="field-row">
        <NumberField
          label="Centre x (m)"
          value={block.x}
          min={0}
          max={room.widthM}
          step={0.1}
          onChange={(x) => onChange({ x })}
        />
        <NumberField
          label="Centre y (m)"
          value={block.y}
          min={0}
          max={room.lengthM}
          step={0.1}
          onChange={(y) => onChange({ y })}
        />
      </div>
      <button type="button" className="button danger" onClick={onDelete}>
        <Trash2 size={16} aria-hidden="true" /> Delete {block.label || 'seats'}
      </button>
      <p className="hint">
        Row A is nearest the stage; seat 1 is on the left. Point at a chair to read its level. Drag
        a person onto a chair to sit them in it. Seats don't block sound.
      </p>
    </section>
  )
}
