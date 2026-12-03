import { Link2, MousePointerClick, Trash2, Volume2, VolumeX, Wand2 } from 'lucide-react'
import { useId } from 'react'
import type { Room } from '../acoustics/geometry'
import type { SpeakerModel } from '../model/library'
import type { PerformerLevel } from '../model/foldback'
import type { LinkInfo } from '../model/links'
import {
  startingHeight,
  type PlacedSpeaker,
  type SpeakerMount,
  type SpeakerRole,
} from '../model/speakers'
import { NumberField } from './NumberField'

interface Props {
  speaker: PlacedSpeaker | null
  models: readonly SpeakerModel[]
  room: Room
  onChange: (changes: Partial<PlacedSpeaker>) => void
  onChangeModel: (modelId: string) => void
  onDelete: () => void
  /** Main speakers this delay speaker could be linked to. */
  mains: readonly PlacedSpeaker[]
  /** How this speaker is timed to its linked main, or null if not linked. */
  link: LinkInfo | null
  /** The main speaker auto-align would link to (the nearest), or null. */
  autoAlignTo: PlacedSpeaker | null
  speedMps: number
  offsetMs: number
  onLink: (mainId: string | null) => void
  onAutoAlign: () => void
  /** Switch the speaker off or back on. */
  onToggleMute: () => void
  /** Foldback only: what the performer hears from this wedge. */
  performer: PerformerLevel | null
}

/** Settings for the selected speaker. */
export function SpeakerPanel({
  speaker,
  models,
  room,
  onChange,
  onChangeModel,
  onDelete,
  mains,
  link,
  autoAlignTo,
  speedMps,
  offsetMs,
  onLink,
  onAutoAlign,
  onToggleMute,
  performer,
}: Props) {
  const linkId = useId()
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
      <button
        type="button"
        className="button mute-button"
        aria-pressed={speaker.muted}
        onClick={onToggleMute}
        title="Mute or unmute (M)"
      >
        {speaker.muted ? (
          <>
            <VolumeX size={16} aria-hidden="true" /> Muted: click to unmute
          </>
        ) : (
          <>
            <Volume2 size={16} aria-hidden="true" /> Mute {speaker.label}
          </>
        )}
      </button>
      {speaker.muted && (
        <p className="hint">
          {speaker.label} is switched off. It keeps its settings, but levels, delays, waves, the
          power check and the worked sheet leave it out until you unmute it.
        </p>
      )}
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
            <option value="foldback">Foldback monitor</option>
          </select>
        </div>
      </div>
      {speaker.role !== 'foldback' && (
        <div className="field">
          <label htmlFor="speaker-mount">Mounting</label>
          <select
            id="speaker-mount"
            value={speaker.mount}
            onChange={(e) => {
              // Moving it to the new mounting's usual height (you can still type any height).
              const mount = e.target.value as SpeakerMount
              onChange({ mount, z: startingHeight(speaker.role, mount, room) })
            }}
          >
            <option value="stand">On a stand</option>
            <option value="hung">Hung from the ceiling</option>
          </select>
        </div>
      )}
      {speaker.role === 'foldback' && (
        <div className="delay-settings">
          <NumberField
            label="Performer distance (m)"
            value={speaker.performerDistanceM}
            min={0.3}
            max={10}
            step={0.1}
            onChange={(performerDistanceM) => onChange({ performerDistanceM })}
          />
          {performer && (
            <div className="linked-delay">
              <p>
                Performer at {performer.distanceM.toFixed(2)} m hears{' '}
                <strong>
                  {performer.splDb === null ? '—' : `${performer.splDb.toFixed(1)} dB`}
                </strong>
              </p>
              {performer.splDb !== null && performer.model ? (
                <p className="working">
                  {performer.model.sensitivityDb} + 10 × log10({speaker.powerW}) − 20 × log10(
                  {performer.distanceM.toFixed(2)})
                </p>
              ) : (
                performer.problem && <p className="result-problem">{performer.problem}</p>
              )}
            </div>
          )}
          <p className="hint">
            Foldback faces the performers, so it is not counted in the audience levels, level map,
            seats, power check, delays or waves.
          </p>
        </div>
      )}
      {model && <p className="hint">This model is rated to {model.powerContinuousW} W.</p>}
      {speaker.role === 'delay' && (
        <div className="delay-settings">
          {!link && (
            <>
              <button
                type="button"
                className="button primary"
                disabled={!autoAlignTo}
                onClick={onAutoAlign}
              >
                <Wand2 size={16} aria-hidden="true" /> Auto-align delay
              </button>
              <p className="hint">
                {autoAlignTo
                  ? `Links ${speaker.label} to ${autoAlignTo.label}, the nearest main speaker, and keeps its delay in time automatically. Shortcut: double-click the speaker.`
                  : 'Add a main speaker first: the delay is timed from it.'}
              </p>
            </>
          )}

          <div className="field">
            <label htmlFor={linkId}>
              <Link2 size={14} aria-hidden="true" /> Linked to main speaker
            </label>
            <select
              id={linkId}
              value={link?.main.id ?? ''}
              onChange={(e) => onLink(e.target.value || null)}
            >
              <option value="">Not linked (set the delay by hand)</option>
              {mains.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          {link ? (
            <div className="linked-delay">
              <p>
                Delay: <strong>{speaker.delayMs.toFixed(1)} ms</strong>, kept in time with{' '}
                {link.main.label} automatically.
              </p>
              <p className="working">
                {link.distanceM.toFixed(2)} m from {link.main.label} ÷ {speedMps.toFixed(1)} m/s ×
                1000 + {offsetMs} ms offset. It updates when either speaker moves or the
                temperature or offset changes.
              </p>
            </div>
          ) : (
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
        </div>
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
        <NumberField
          label="Height, z (m)"
          value={speaker.z}
          min={0}
          max={room.heightM}
          step={0.1}
          onChange={(z) => onChange({ z })}
        />
      </div>
      <button type="button" className="button danger" onClick={onDelete}>
        <Trash2 size={16} aria-hidden="true" /> Delete {speaker.label}
      </button>
      <p className="hint">
        Keys: M mutes or unmutes it. Delete removes it. Arrow keys move it 0.1 m (hold Shift for 1 m). Ctrl+Z undoes.
      </p>
    </section>
  )
}
