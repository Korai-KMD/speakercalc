import { Trash2 } from 'lucide-react'
import type { Room } from '../acoustics/geometry'
import type { Listener } from '../model/listeners'
import { NumberField } from './NumberField'

interface Props {
  listener: Listener
  room: Room
  onChange: (changes: Partial<Listener>) => void
  onDelete: () => void
}

/** Position of the selected listener. */
export function ListenerPanel({ listener, room, onChange, onDelete }: Props) {
  return (
    <section className="panel">
      <h2>Selected: {listener.label}</h2>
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
      <p className="hint">Ear height: about 1.2 m sitting, 1.7 m standing.</p>
      <button type="button" className="button danger" onClick={onDelete}>
        <Trash2 size={16} aria-hidden="true" /> Delete {listener.label}
      </button>
      <p className="hint">
        Keys: Delete removes it. Arrow keys move it 0.1 m (hold Shift for 1 m). Ctrl+Z undoes.
      </p>
    </section>
  )
}
