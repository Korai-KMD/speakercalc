import { MousePointerClick, Trash2 } from 'lucide-react'
import type { Room } from '../acoustics/geometry'
import type { PlacedSpeaker, SpeakerRole } from '../model/speakers'
import { NumberField } from './NumberField'

interface Props {
  speaker: PlacedSpeaker | null
  room: Room
  onChange: (changes: Partial<PlacedSpeaker>) => void
  onDelete: () => void
}

/** Settings for the selected speaker. */
export function SpeakerPanel({ speaker, room, onChange, onDelete }: Props) {
  if (!speaker) {
    return (
      <section className="panel">
        <h2>Selected speaker</h2>
        <p className="hint">
          <MousePointerClick size={16} aria-hidden="true" /> Click a speaker in the room to change
          it, or drag it to move it.
        </p>
      </section>
    )
  }

  return (
    <section className="panel">
      <h2>Selected: {speaker.label}</h2>
      <div className="field">
        <label htmlFor="speaker-role">Role</label>
        <select
          id="speaker-role"
          value={speaker.role}
          onChange={(e) => onChange({ role: e.target.value as SpeakerRole })}
        >
          <option value="main">Main</option>
          <option value="delay">Delay</option>
        </select>
      </div>
      <div className="field-row">
        <NumberField
          label="Across, x (m)"
          value={speaker.x}
          min={0}
          max={room.widthM}
          step={0.1}
          onChange={(x) => onChange({ x })}
        />
        <NumberField
          label="Along, y (m)"
          value={speaker.y}
          min={0}
          max={room.lengthM}
          step={0.1}
          onChange={(y) => onChange({ y })}
        />
      </div>
      <button type="button" className="button danger" onClick={onDelete}>
        <Trash2 size={16} aria-hidden="true" /> Delete {speaker.label}
      </button>
      <p className="hint">You can also press Delete.</p>
    </section>
  )
}
