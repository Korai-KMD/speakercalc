import { AlertTriangle, CheckCircle2, ClipboardList } from 'lucide-react'
import { PRECEDENCE_WINDOW_MS, type TimingStatus } from '../model/delays'
import type { Listener } from '../model/listeners'
import { reachedBy, type WavesReport as Report } from '../model/wavesReport'
import { useWaveClock, type WaveClockSettings } from './useWaveClock'

interface Props {
  report: Report
  /** The wave clock settings, for the live "reached" line. */
  clock: WaveClockSettings
  onSelectPerson: (id: string) => void
}

/** Most names listed in one timing line before "and N more". */
const MAX_NAMES = 10

const TIMING_TEXT: Record<TimingStatus, string> = { ok: 'Fine', early: 'Delay first', echo: 'Echo' }

function names(people: readonly Listener[]): string {
  const shown = people.slice(0, MAX_NAMES).map((p) => p.label).join(', ')
  return people.length > MAX_NAMES ? `${shown} and ${people.length - MAX_NAMES} more` : shown
}

/**
 * Beside the room while the sound waves play: what everyone hears, in one
 * place, instead of numbers moving around on the rings.
 */
export function WavesReport({ report, clock, onSelectPerson }: Props) {
  const { tMs } = useWaveClock(clock)
  const { people, loudest, quietest, byTiming } = report

  return (
    <section className="panel">
      <h2>
        <ClipboardList size={18} aria-hidden="true" /> Sound waves report
      </h2>
      {people.length === 0 ? (
        <p className="hint">Add people to the room to see what each of them hears.</p>
      ) : (
        <>
          <p aria-live="off">
            The sound has reached <strong>{reachedBy(report, tMs)}</strong> of {people.length}{' '}
            {people.length === 1 ? 'person' : 'people'}.
          </p>

          {loudest && quietest ? (
            <ul className="report-summary">
              <li>
                Loudest: {loudest.listener.label}, <strong>{loudest.levelDb?.toFixed(1)} dB</strong>
              </li>
              <li>
                Quietest: {quietest.listener.label}, <strong>{quietest.levelDb?.toFixed(1)} dB</strong>
              </li>
              <li>
                Difference: {((loudest.levelDb as number) - (quietest.levelDb as number)).toFixed(1)} dB
              </li>
            </ul>
          ) : (
            <p className="hint">Add a speaker (or unmute one) to see the levels.</p>
          )}

          <h3 className="report-heading">Timing</h3>
          {byTiming.ok.length > 0 && (
            <p className="status-ok">
              <CheckCircle2 size={16} aria-hidden="true" /> Fine ({byTiming.ok.length}): stage first, delay
              speakers within {PRECEDENCE_WINDOW_MS} ms.
            </p>
          )}
          {byTiming.early.length > 0 && (
            <p className="status-warn">
              <AlertTriangle size={16} aria-hidden="true" /> Delay first ({byTiming.early.length}):{' '}
              {names(byTiming.early)}. The sound seems to come from the delay speaker.
            </p>
          )}
          {byTiming.echo.length > 0 && (
            <p className="status-warn">
              <AlertTriangle size={16} aria-hidden="true" /> Echo ({byTiming.echo.length}):{' '}
              {names(byTiming.echo)}. A delay speaker arrives more than {PRECEDENCE_WINDOW_MS} ms after the
              stage.
            </p>
          )}
          <p className="hint">Timing uses the delay set on each delay speaker.</p>

          <div className="report-table">
            <table className="results-table">
              <thead>
                <tr>
                  <th scope="col">Person</th>
                  <th scope="col">Level</th>
                  <th scope="col">First sound</th>
                  <th scope="col">Timing</th>
                </tr>
              </thead>
              <tbody>
                {people.map((p) => (
                  <tr key={p.listener.id}>
                    <th scope="row">
                      <button type="button" className="link-button" onClick={() => onSelectPerson(p.listener.id)}>
                        {p.listener.label}
                      </button>
                    </th>
                    <td>{p.levelDb === null ? '–' : `${p.levelDb.toFixed(1)} dB`}</td>
                    <td>{p.first ? `${p.first.speaker.label}, ${p.first.arrivalMs.toFixed(1)} ms` : '–'}</td>
                    <td>{p.timing ? TIMING_TEXT[p.timing] : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}
