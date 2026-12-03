import { Pause, Play, RotateCcw, Waves } from 'lucide-react'
import { useId } from 'react'
import type { Listener } from '../model/listeners'
import type { Arrival } from '../model/waves'

interface Props {
  playing: boolean
  onPlayPause: () => void
  onRestart: () => void
  slowdown: number
  onSlowdownChange: (slowdown: number) => void
  useDelays: boolean
  onUseDelaysChange: (on: boolean) => void
  /** People light up when a clap reaches them (W key). */
  showFlash: boolean
  listener: Listener | null
  arrivals: readonly Arrival[]
}

export const SLOWDOWN_CHOICES = [50, 100, 200, 400]

/** Controls for the sound-wave animation, and when each clap reaches the listener. */
export function WavesPanel({
  playing,
  onPlayPause,
  onRestart,
  slowdown,
  onSlowdownChange,
  useDelays,
  onUseDelaysChange,
  showFlash,
  listener,
  arrivals,
}: Props) {
  const speedId = useId()
  const delaysId = useId()
  const first = arrivals[0]

  return (
    <section className="panel">
      <h2>
        <Waves size={18} aria-hidden="true" /> Sound waves
      </h2>
      <p className="hint">
        Every speaker sends out one clap. It spreads out at the speed of sound as a growing ball
        that fills the whole room, up, down and sideways; each ring is that ball seen from above
        (in the 3D view you see the ball itself, cut off at the walls).
        Thick, dark rings are loud; thin, faint rings are quiet. The Sound waves report beside
        the room sums up what everyone hears. Listeners light up when a clap reaches their ears, which takes longer for a
        speaker high above them.
      </p>

      <div className="demo-controls">
        <button type="button" className="button primary" onClick={onPlayPause}>
          {playing ? (
            <>
              <Pause size={16} aria-hidden="true" /> Pause
            </>
          ) : (
            <>
              <Play size={16} aria-hidden="true" /> Play
            </>
          )}
        </button>
        <button type="button" className="button" onClick={onRestart}>
          <RotateCcw size={16} aria-hidden="true" /> Start again
        </button>
      </div>

      <div className="field-row">
        <div className="field">
          <label htmlFor={speedId}>Slow motion</label>
          <select
            id={speedId}
            value={slowdown}
            onChange={(e) => onSlowdownChange(Number(e.target.value))}
          >
            {SLOWDOWN_CHOICES.map((s) => (
              <option key={s} value={s}>
                {s}× slower
              </option>
            ))}
          </select>
        </div>
      </div>
      <label className="checkbox" htmlFor={delaysId}>
        <input
          id={delaysId}
          type="checkbox"
          checked={useDelays}
          onChange={(e) => onUseDelaysChange(e.target.checked)}
        />
        Delay speakers wait their delay setting
      </label>
      <p className="hint">
        Turn this off to see the problem delay times fix: the nearby speaker gets to the listener
        first.
      </p>
      <p className="hint">
        {showFlash ? 'Press W to hide' : 'The flash is off: press W to show'} the flash when the
        sound reaches people.
      </p>

      {listener && arrivals.length > 0 && first && (
        <>
          <h3 className="panel-subhead">Arrivals at {listener.label}</h3>
          <table className="results-table">
            <thead>
              <tr>
                <th scope="col">Speaker</th>
                <th scope="col">Arrives</th>
                <th scope="col">Level</th>
              </tr>
            </thead>
            <tbody>
              {arrivals.map((a, i) => (
                <tr key={a.speaker.id}>
                  <th scope="row">{a.speaker.label}</th>
                  <td>
                    {a.arrivalMs.toFixed(1)} ms
                    {i > 0 && (
                      <span className="library-detail">
                        +{(a.arrivalMs - first.arrivalMs).toFixed(1)} ms
                      </span>
                    )}
                  </td>
                  <td>{a.levelDb !== null ? `${a.levelDb.toFixed(1)} dB` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hint">
            {first.speaker.role === 'main'
              ? `${first.speaker.label} (a main speaker) arrives first, so the sound seems to come from the stage.`
              : `${first.speaker.label} (a delay speaker) arrives first, so the sound seems to come from it, not the stage.`}{' '}
            Claps less than about 30 ms apart are heard as one sound.
          </p>
        </>
      )}
      {!listener && <p className="hint">Click a person to see when each clap reaches them.</p>}
    </section>
  )
}
