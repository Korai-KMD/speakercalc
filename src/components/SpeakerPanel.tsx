import { MousePointerClick, Trash2 } from 'lucide-react'
import type { Room } from '../acoustics/geometry'
import type { SpeakerModel } from '../model/library'
import type { PlacedSpeaker, SpeakerRole } from '../model/speakers'
import { NumberField } from './NumberField'

interface Props {
  speaker: PlacedSpeaker | null
  models: readonly SpeakerModel[]
  room: Room
  onChange: (changes: Partial<PlacedSpeaker>) => void
  onChangeModel: (modelId: string) => void
  onDelete: () => void
}

/** Settings for the selected speaker. */
export function SpeakerPanel({ speaker, models, room, onChange, onChangeModel, onDelete }: Props) {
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

  const model = models.find((m) => m.id === speaker.modelId)

  return (
    <section className="panel">
      <h2>Selected: {speaker.label}</h2>
      <div className="field">
        <label htmlFor="speaker-model">Model</label>
        <select
          id="speaker-model"
          value={speaker.modelId}
          onChange={(e) => onChangeModel(e.target.value)}
        >
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.manufacturer} {m.model}
            </option>
          ))}
        </select>
      </div>
      <div className="field-row">
        <NumberField
          label="Power (W)"
          value={speaker.powerW}
          min={1}
          max={model?.powerContinuousW ?? 1}
          decimals={0}
          onChange={(powerW) => onChange({ powerW })}
        />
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
      </div>
      {model && <p className="hint">This model is rated to {model.powerContinuousW} W.</p>}
      {speaker.role === 'delay' && (
        <NumberField
          label="Delay setting (ms)"
          value={speaker.delayMs}
          min={0}
          max={500}
          step={0.1}
          decimals={1}
          onChange={(delayMs) => onChange({ delayMs })}
        />
      )}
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
      <p className="hint">
        Keys: Delete removes it. Arrow keys move it 0.1 m (hold Shift for 1 m). Ctrl+Z undoes.
      </p>
    </section>
  )
}
