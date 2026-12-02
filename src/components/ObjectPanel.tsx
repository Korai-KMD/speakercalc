import { Trash2 } from 'lucide-react'
import { useId } from 'react'
import type { Room } from '../acoustics/geometry'
import { MIN_OBJECT_M, OBJECT_SUGGESTIONS, type RoomObject } from '../model/objects'
import { NumberField } from './NumberField'

interface Props {
  object: RoomObject
  room: Room
  onChange: (changes: Partial<RoomObject>) => void
  onDelete: () => void
}

/** Name, size and position of the selected object. */
export function ObjectPanel({ object, room, onChange, onDelete }: Props) {
  const labelId = useId()
  const listId = useId()
  return (
    <section className="panel">
      <h2>Selected: {object.label || 'object'}</h2>
      <div className="field">
        <label htmlFor={labelId}>Name</label>
        <input
          id={labelId}
          type="text"
          list={listId}
          maxLength={40}
          value={object.label}
          onChange={(e) => onChange({ label: e.target.value })}
        />
        <datalist id={listId}>
          {OBJECT_SUGGESTIONS.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </div>
      <div className="field-row">
        <NumberField
          label="Width (m)"
          value={object.widthM}
          min={MIN_OBJECT_M}
          max={room.widthM}
          step={0.5}
          onChange={(widthM) => onChange({ widthM })}
        />
        <NumberField
          label="Length (m)"
          value={object.lengthM}
          min={MIN_OBJECT_M}
          max={room.lengthM}
          step={0.5}
          onChange={(lengthM) => onChange({ lengthM })}
        />
        <NumberField
          label="Height (m)"
          value={object.heightM}
          min={0.1}
          max={room.heightM}
          step={0.1}
          onChange={(heightM) => onChange({ heightM })}
        />
      </div>
      <div className="field-row">
        <NumberField
          label="Centre x (m)"
          value={object.x}
          min={0}
          max={room.widthM}
          step={0.1}
          onChange={(x) => onChange({ x })}
        />
        <NumberField
          label="Centre y (m)"
          value={object.y}
          min={0}
          max={room.lengthM}
          step={0.1}
          onChange={(y) => onChange({ y })}
        />
      </div>
      <p className="hint">Objects are drawn only. They do not block or absorb sound.</p>
      <button type="button" className="button danger" onClick={onDelete}>
        <Trash2 size={16} aria-hidden="true" /> Delete {object.label || 'object'}
      </button>
      <p className="hint">
        Keys: Delete removes it. Arrow keys move it 0.1 m (hold Shift for 1 m). Ctrl+Z undoes.
      </p>
    </section>
  )
}
