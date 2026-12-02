import { Armchair, PersonStanding, Trash2 } from 'lucide-react'
import type { Room } from '../acoustics/geometry'
import { DEFAULT_EAR_HEIGHT_M, STANDING_EAR_HEIGHT_M, type Listener } from '../model/listeners'
import { NumberField } from './NumberField'

interface Props {
  listener: Listener
  room: Room
  /** The combined level this person hears, in dB, or null if it can't be worked out. */
  levelDb: number | null
  onChange: (changes: Partial<Listener>) => void
  onDelete: () => void
}

/** The selected person: what they hear, sitting or standing, and where they are. */
export function ListenerPanel({ listener, room, levelDb, onChange, onDelete }: Props) {
  const sitting = listener.z === DEFAULT_EAR_HEIGHT_M
  const standing = listener.z === STANDING_EAR_HEIGHT_M
  return (
    <section className="panel">
      <h2>Selected: person {listener.label}</h2>
      <p className="person-hears">
        Hears{' '}
        <strong>{levelDb === null ? '— (add a speaker)' : `${levelDb.toFixed(1)} dB`}</strong>
      </p>
      <div className="button-row">
        <button
          type="button"
          className="button small"
          aria-pressed={sitting}
          onClick={() => onChange({ z: Math.min(DEFAULT_EAR_HEIGHT_M, room.heightM) })}
        >
          <Armchair size={14} aria-hidden="true" /> Sitting ({DEFAULT_EAR_HEIGHT_M} m)
        </button>
        <button
          type="button"
          className="button small"
          aria-pressed={standing}
          onClick={() => onChange({ z: Math.min(STANDING_EAR_HEIGHT_M, room.heightM) })}
        >
          <PersonStanding size={14} aria-hidden="true" /> Standing ({STANDING_EAR_HEIGHT_M} m)
        </button>
      </div>
      <div className="field-row">
        <NumberField
          label="Across, x (m)"
          value={listener.x}
          min={0}
          max={room.widthM}
          step={0.1}
          onChange={(x) => onChange({ x })}
        />
        <NumberField
          label="Along, y (m)"
          value={listener.y}
          min={0}
          max={room.lengthM}
          step={0.1}
          onChange={(y) => onChange({ y })}
        />
        <NumberField
          label="Ear height, z (m)"
          value={listener.z}
          min={0}
          max={room.heightM}
          step={0.1}
          onChange={(z) => onChange({ z })}
        />
      </div>
      <p className="hint">
        The level is worked out at their ears. Drag them onto a chair to sit them in it.
      </p>
      <button type="button" className="button danger" onClick={onDelete}>
        <Trash2 size={16} aria-hidden="true" /> Delete {listener.label}
      </button>
      <p className="hint">
        Keys: Delete removes it. Arrow keys move it 0.1 m (hold Shift for 1 m). Ctrl+Z undoes.
      </p>
    </section>
  )
}
