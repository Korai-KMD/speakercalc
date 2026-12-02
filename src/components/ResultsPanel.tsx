import { AlertTriangle, User, Volume2 } from 'lucide-react'
import type { Listener, ListenerLevels } from '../model/listeners'

interface Props {
  listener: Listener | null
  levels: ListenerLevels | null
}

/** Level from every speaker at the active listener, and the combined total. */
export function ResultsPanel({ listener, levels }: Props) {
  if (!listener || !levels) {
    return (
      <section className="panel">
        <h2>
          <User size={18} aria-hidden="true" /> What this person hears
        </h2>
        <p className="hint">Add a person and click them to see how loud it is there.</p>
      </section>
    )
  }

  return (
    <section className="panel" aria-live="polite">
      <h2>
        <User size={18} aria-hidden="true" /> Listener {listener.label}
      </h2>
      <p className="hint">
        {listener.x.toFixed(2)} m across, {listener.y.toFixed(2)} m along
      </p>

      <p className="result-label">
        <Volume2 size={16} aria-hidden="true" /> Combined level
      </p>
      {levels.totalDb !== null ? (
        <p className="result-big">{levels.totalDb.toFixed(1)} dB</p>
      ) : (
        <p className="result-problem" role="alert">
          <AlertTriangle size={16} aria-hidden="true" /> {levels.problem}
        </p>
      )}

      {levels.rows.length > 0 && (
        <table className="results-table">
          <thead>
            <tr>
              <th scope="col">Speaker</th>
              <th scope="col">Distance</th>
              <th scope="col">Level</th>
            </tr>
          </thead>
          <tbody>
            {levels.rows.map((r) => (
              <tr key={r.speaker.id}>
                <th scope="row">
                  {r.speaker.label}
                  <span className="library-detail">
                    {r.model?.model ?? 'Unknown model'}, {Math.round(r.speaker.powerW)} W
                  </span>
                </th>
                <td>{r.distanceM.toFixed(2)} m</td>
                <td>{r.splDb !== null ? `${r.splDb.toFixed(1)} dB` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="hint">
        Level = sensitivity + 10 × log10(power) − 20 × log10(distance). Speakers are combined as
        10 × log10(Σ 10^(L/10)). No walls or reflections, so real rooms will be a little louder.
      </p>
    </section>
  )
}
