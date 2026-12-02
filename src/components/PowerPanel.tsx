import { AlertTriangle, CheckCircle2, Zap } from 'lucide-react'
import type { PowerRow } from '../model/power'
import { NumberField } from './NumberField'

interface Props {
  rows: readonly PowerRow[]
  targetDb: number
  headroomDb: number
  hasListeners: boolean
  onTargetChange: (db: number) => void
  onHeadroomChange: (db: number) => void
  /** Set a speaker's power. */
  onSetPower: (speakerId: string, powerW: number) => void
}

/** How many watts each speaker needs to reach the target level at its listeners. */
export function PowerPanel({
  rows,
  targetDb,
  headroomDb,
  hasListeners,
  onTargetChange,
  onHeadroomChange,
  onSetPower,
}: Props) {
  return (
    <section className="panel">
      <h2>
        <Zap size={18} aria-hidden="true" /> Amplifier power
      </h2>
      <div className="field-row">
        <NumberField
          label="Target level (dB)"
          value={targetDb}
          min={60}
          max={130}
          decimals={1}
          onChange={onTargetChange}
        />
        <NumberField
          label="Headroom (dB)"
          value={headroomDb}
          min={0}
          max={20}
          decimals={1}
          onChange={onHeadroomChange}
        />
      </div>
      <p className="hint">
        Each listener is covered by their nearest speaker. A speaker needs enough power for{' '}
        {targetDb} + {headroomDb} = {targetDb + headroomDb} dB at the furthest listener it covers, on
        its own, so this errs on the safe side.
      </p>

      {rows.length === 0 && <p className="hint">Add speakers to check their power.</p>}
      {rows.length > 0 && !hasListeners && (
        <p className="hint">Add listeners: power is worked out for the places people stand.</p>
      )}

      {hasListeners &&
        rows.map((r) => (
          <div key={r.speaker.id} className="delay-row">
            <div className="delay-head">
              <strong>{r.speaker.label}</strong>
              <span className="result-medium">
                {r.neededW !== null ? `${Math.round(r.neededW)} W` : '—'}
              </span>
            </div>
            {r.furthest && r.status !== 'problem' && (
              <p className="working">
                Covers {r.covers.map((l) => l.label).join(', ')}. Furthest: {r.furthest.listener.label}{' '}
                at {r.furthest.distanceM.toFixed(2)} m. Set to {Math.round(r.speaker.powerW)} W, rated{' '}
                {r.model?.powerContinuousW} W.
              </p>
            )}
            {r.status === 'ok' && (
              <p className="status-ok">
                <CheckCircle2 size={16} aria-hidden="true" /> Enough at the current setting.
              </p>
            )}
            {r.status === 'raise' && r.suggestedW !== null && (
              <p className="status-warn">
                <AlertTriangle size={16} aria-hidden="true" /> The power setting is too low.{' '}
                <button
                  type="button"
                  className="button small"
                  onClick={() => onSetPower(r.speaker.id, r.suggestedW as number)}
                >
                  Set to {r.suggestedW} W
                </button>
              </p>
            )}
            {r.status === 'over-rating' && (
              <p className="result-problem" role="alert">
                <AlertTriangle size={16} aria-hidden="true" />
                Needs more than its {r.model?.powerContinuousW} W rating. Move it closer, add a
                delay speaker, or pick a louder model.
              </p>
            )}
            {r.status === 'no-listeners' && (
              <p className="hint">No listener is nearest to this speaker.</p>
            )}
            {r.status === 'problem' && (
              <p className="result-problem" role="alert">
                <AlertTriangle size={16} aria-hidden="true" /> {r.problem}
              </p>
            )}
          </div>
        ))}
    </section>
  )
}
