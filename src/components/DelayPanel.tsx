import { AlertTriangle, Timer } from 'lucide-react'
import type { ListenerDelays } from '../model/delays'
import type { Listener } from '../model/listeners'
import { NumberField } from './NumberField'

interface Props {
  listener: Listener | null
  delays: ListenerDelays | null
  temperatureC: number
  offsetMs: number
  onOffsetChange: (offsetMs: number) => void
}

export const MIN_OFFSET_MS = 0
export const MAX_OFFSET_MS = 50

/** Delay time for each delay speaker at the active listener, with the working shown. */
export function DelayPanel({ listener, delays, temperatureC, offsetMs, onOffsetChange }: Props) {
  return (
    <section className="panel">
      <h2>
        <Timer size={18} aria-hidden="true" /> Delay times
      </h2>

      {!listener || !delays ? (
        <p className="hint">Add a listener and click it to work out delay times for that seat.</p>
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

          {delays.rows.map((r) => (
            <div key={r.speaker.id} className="delay-row">
              <div className="delay-head">
                <strong>{r.speaker.label}</strong>
                <span className="result-medium">{r.delayMs.toFixed(1)} ms</span>
              </div>
              {r.behindMain ? (
                <p className="result-problem" role="alert">
                  <AlertTriangle size={16} aria-hidden="true" />
                  {r.speaker.label} is further from {listener.label} ({r.delayDistanceM.toFixed(2)} m)
                  than the main speaker ({delays.mainDistanceM?.toFixed(2)} m). It does not need a
                  delay here, so it is set to 0 ms. Check where it is placed.
                </p>
              ) : (
                <p className="working">
                  ({delays.mainDistanceM?.toFixed(2)} m − {r.delayDistanceM.toFixed(2)} m) ÷{' '}
                  {delays.speedMps.toFixed(1)} m/s × 1000 = {r.travelMs.toFixed(1)} ms, plus the{' '}
                  {offsetMs} ms offset
                </p>
              )}
            </div>
          ))}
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
