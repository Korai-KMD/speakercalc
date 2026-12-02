import { AlertTriangle, CheckCircle2, Crosshair, Timer } from 'lucide-react'
import { PRECEDENCE_WINDOW_MS, type DelayRow, type ListenerDelays } from '../model/delays'
import type { Listener } from '../model/listeners'
import { NumberField } from './NumberField'

interface Props {
  listener: Listener | null
  delays: ListenerDelays | null
  temperatureC: number
  offsetMs: number
  onOffsetChange: (offsetMs: number) => void
  /** Move a delay speaker into line with the main speaker and set its delay. */
  onAlign: (speakerId: string) => void
  /** Set every delay speaker's delay for this listener, without moving them. */
  onSetAll: () => void
}

export const MIN_OFFSET_MS = 0
export const MAX_OFFSET_MS = 50

function TimingCheck({ row }: { row: DelayRow }) {
  const gap = row.gapMs.toFixed(1)
  if (row.timing === 'ok') {
    return (
      <p className="status-ok">
        <CheckCircle2 size={16} aria-hidden="true" /> Set to {row.settingMs.toFixed(1)} ms: arrives{' '}
        {gap} ms after the stage. Heard as one sound from the stage.
      </p>
    )
  }
  return (
    <p className="status-warn">
      <AlertTriangle size={16} aria-hidden="true" />
      {row.timing === 'early'
        ? `Set to ${row.settingMs.toFixed(1)} ms: arrives ${Math.abs(row.gapMs).toFixed(1)} ms before the stage, so the sound seems to come from ${row.speaker.label}.`
        : `Set to ${row.settingMs.toFixed(1)} ms: arrives ${gap} ms after the stage, more than ${PRECEDENCE_WINDOW_MS} ms, so it is heard as an echo.`}
    </p>
  )
}

/** Delay time for each delay speaker at the active listener, with the working and alignment. */
export function DelayPanel({
  listener,
  delays,
  temperatureC,
  offsetMs,
  onOffsetChange,
  onAlign,
  onSetAll,
}: Props) {
  const canAlign = Boolean(listener && delays?.main && delays.rows.length > 0)

  return (
    <section className="panel">
      <h2>
        <Timer size={18} aria-hidden="true" /> Delay times
      </h2>

      {!listener || !delays ? (
        <p className="hint">Add a person and click them to work out delay times for where they are.</p>
      ) : (
        <>
          <p className="hint">
            Measured to {listener.label}. Speed of sound at {temperatureC} °C: c = 331.3 + 0.606 ×{' '}
            {temperatureC} = {delays.speedMps.toFixed(1)} m/s.
          </p>
          {delays.main && delays.mainDistanceM !== null && (
            <p className="hint">
              Nearest main speaker: {delays.main.label}, {delays.mainDistanceM.toFixed(2)} m away.
            </p>
          )}
          {delays.problem && <p className="hint">{delays.problem}</p>}

          {canAlign && (
            <button type="button" className="button" onClick={onSetAll}>
              <Timer size={16} aria-hidden="true" /> Set all delays for {listener.label}
            </button>
          )}

          {delays.rows.map((r) => (
            <div key={r.speaker.id} className="delay-row">
              <div className="delay-head">
                <strong>
                  {r.speaker.label}{' '}
                  <span className="library-detail">
                    {r.linked ? `linked to ${r.main.label}, needs` : 'needs'}
                  </span>
                </strong>
                <span className="result-medium">{r.delayMs.toFixed(1)} ms</span>
              </div>
              {r.speaker.linkedMainId && !r.linked && (
                <p className="hint">
                  <AlertTriangle size={16} aria-hidden="true" /> Its linked main speaker is muted, so
                  this is measured from {r.main.label}, the nearest main speaker that is on.
                </p>
              )}
              {r.behindMain ? (
                <p className="result-problem" role="alert">
                  <AlertTriangle size={16} aria-hidden="true" />
                  {r.speaker.label} is further from {listener.label} ({r.delayDistanceM.toFixed(2)} m)
                  than {r.main.label} ({r.mainDistanceM.toFixed(2)} m). It does not need a
                  delay here, so it is set to 0 ms. Align it to move it in front of {listener.label}.
                </p>
              ) : (
                <>
                  <p className="working">
                    ({r.mainDistanceM.toFixed(2)} m from {r.main.label} − {r.delayDistanceM.toFixed(2)}{' '}
                    m) ÷{' '}
                    {delays.speedMps.toFixed(1)} m/s × 1000 = {r.travelMs.toFixed(1)} ms, plus the{' '}
                    {offsetMs} ms offset
                  </p>
                  <TimingCheck row={r} />
                </>
              )}
              <button
                type="button"
                className="button small"
                onClick={() => onAlign(r.speaker.id)}
                title={`Move ${r.speaker.label} onto the line from ${r.main.label} to ${listener.label}, then set its delay`}
              >
                <Crosshair size={14} aria-hidden="true" /> Align {r.speaker.label} to{' '}
                {listener.label}
              </button>
            </div>
          ))}
          {canAlign && (
            <p className="hint">
              Align moves the speaker onto the straight line from its main speaker to{' '}
              {listener.label} (so its sound comes from the same direction as the stage) and sets its
              delay (so it arrives {offsetMs} ms after the stage). Linked speakers keep their delay in
              time with their main by themselves; Set all only changes unlinked ones. Ctrl+Z undoes
              it.
            </p>
          )}
        </>
      )}

      <NumberField
        label="Precedence offset (ms)"
        value={offsetMs}
        min={MIN_OFFSET_MS}
        max={MAX_OFFSET_MS}
        step={1}
        decimals={1}
        onChange={onOffsetChange}
      />
      {(offsetMs < 10 || offsetMs > 20) && (
        <p className="hint">
          <AlertTriangle size={16} aria-hidden="true" /> The usual offset is 10 to 20 ms. Too little
          and the sound seems to come from the nearby speaker; too much and it becomes an echo.
        </p>
      )}
    </section>
  )
}
