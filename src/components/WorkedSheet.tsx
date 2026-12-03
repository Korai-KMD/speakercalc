import type { Room } from '../acoustics/geometry'
import type { SpeakerModel } from '../model/library'
import { levelsAtListener, type Listener } from '../model/listeners'
import type { RoomObject } from '../model/objects'
import { SEAT_EAR_HEIGHT_M, seatLevels, type SeatBlock } from '../model/seats'
import { buildWorkedSheet, type SeatWorking, type Working } from '../model/sheet'
import { audienceSpeakers, type PlacedSpeaker } from '../model/speakers'
import { RoomView } from './RoomView'

interface Props {
  room: Room
  speakers: readonly PlacedSpeaker[]
  listeners: readonly Listener[]
  objects: readonly RoomObject[]
  seatBlocks: readonly SeatBlock[]
  models: readonly SpeakerModel[]
  temperatureC: number
  offsetMs: number
  targetDb: number
  headroomDb: number
}

const noop = () => {}

function WorkingBlock({ w }: { w: Working }) {
  return (
    <div className="sheet-working">
      <h4>{w.title}</h4>
      <p className="sheet-formula">{w.formula}</p>
      {w.steps.map((step) => (
        <p key={step} className="sheet-step">
          {step}
        </p>
      ))}
      {w.warning && <p className="sheet-warning">Note: {w.warning}</p>}
      <p className="sheet-answer">Answer: {w.answer}</p>
    </div>
  )
}

/**
 * The printable worked sheet. Hidden on screen; the print stylesheet shows
 * only this when you print (and you can save it as a PDF from there).
 */
function SeatBlockWorking({ heading, seat }: { heading: string; seat: SeatWorking }) {
  return (
    <>
      <h4>
        {heading}: {seat.label}
      </h4>
      {seat.levels.map((w) => (
        <WorkingBlock key={w.title} w={w} />
      ))}
      {seat.total && <WorkingBlock w={seat.total} />}
    </>
  )
}

export function WorkedSheet({
  room,
  speakers,
  listeners,
  objects,
  seatBlocks,
  models,
  temperatureC,
  offsetMs,
  targetDb,
  headroomDb,
}: Props) {
  const sheet = buildWorkedSheet({
    speakers,
    listeners,
    models,
    temperatureC,
    offsetMs,
    targetDb,
    headroomDb,
    seatBlocks,
  })
  // For the room picture: the level at each person and seat (muted and foldback left out).
  const audible = audienceSpeakers(speakers)
  const personLevels = new Map(listeners.map((l) => [l.id, levelsAtListener(l, audible, models).totalDb]))
  const levelsBySeatBlock = new Map(seatBlocks.map((b) => [b.id, seatLevels(b, audible, models)]))
  const today = new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <article className="worked-sheet print-only">
      <header>
        <h1>Speaker Planner: worked sheet</h1>
        <p>
          Printed {today}. Room {room.widthM} m wide × {room.lengthM} m long × {room.heightM} m high. Air temperature{' '}
          {temperatureC} °C. Precedence offset {offsetMs} ms.
        </p>
      </header>

      <section>
        <h2>Room</h2>
        <p className="sheet-small">
          Seen from above. (0, 0) is the bottom-left corner; x runs across, y runs along. Main
          speakers are squares, delay speakers diamonds, people green figures with the level they
          hear, seats coloured by level, objects grey boxes.
        </p>
        <RoomView
          room={room}
          speakers={speakers}
          listeners={listeners}
          objects={objects}
          seatBlocks={seatBlocks}
          seatLevels={levelsBySeatBlock}
          personLevels={personLevels}
          models={models}
          selection={null}
          activeListenerId={null}
          onSelect={noop}
          onMove={noop}
          zoomable={false}
        />
      </section>

      <section>
        <h2>Speakers</h2>
        {speakers.length === 0 ? (
          <p>No speakers placed.</p>
        ) : (
          <table className="sheet-table">
            <thead>
              <tr>
                <th>Speaker</th>
                <th>Role</th>
                <th>Model</th>
                <th>Sensitivity (1 W / 1 m)</th>
                <th>Power</th>
                <th>Rated power</th>
                <th>Delay setting</th>
                <th>x</th>
                <th>y</th>
                <th>z (height)</th>
              </tr>
            </thead>
            <tbody>
              {speakers.map((s) => {
                const model = models.find((md) => md.id === s.modelId)
                return (
                  <tr key={s.id}>
                    <td>{s.label}</td>
                    <td>
                      {{ main: 'Main', delay: 'Delay', foldback: 'Foldback' }[s.role]}
                      {s.mount === 'hung' && s.role !== 'foldback' ? ', hung' : ''}
                      {s.role === 'foldback' ? ' (performers only, not counted)' : ''}
                      {s.muted ? ' (muted, not counted)' : ''}
                    </td>
                    <td>{model ? `${model.manufacturer} ${model.model}` : 'Unknown'}</td>
                    <td>{model ? `${model.sensitivityDb} dB` : '—'}</td>
                    <td>{Math.round(s.powerW)} W</td>
                    <td>{model ? `${model.powerContinuousW} W` : '—'}</td>
                    <td>
                      {s.role === 'delay'
                        ? `${s.delayMs.toFixed(1)} ms${
                            s.linkedMainId
                              ? ` (linked to ${speakers.find((m) => m.id === s.linkedMainId)?.label})`
                              : ''
                          }`
                        : '—'}
                    </td>
                    <td>{s.x.toFixed(2)} m</td>
                    <td>{s.y.toFixed(2)} m</td>
                    <td>{s.z.toFixed(2)} m</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </section>

      <section>
        <h2>People</h2>
        {listeners.length === 0 ? (
          <p>No people placed, so there are no levels or delay times to show.</p>
        ) : (
          <table className="sheet-table">
            <thead>
              <tr>
                <th>Person</th>
                <th>x</th>
                <th>y</th>
                <th>z (ears)</th>
                <th>Hears</th>
              </tr>
            </thead>
            <tbody>
              {listeners.map((l) => (
                <tr key={l.id}>
                  <td>{l.label}</td>
                  <td>{l.x.toFixed(2)} m</td>
                  <td>{l.y.toFixed(2)} m</td>
                  <td>{l.z.toFixed(2)} m</td>
                  <td>{(() => {
                    const level = personLevels.get(l.id)
                    return level == null ? '—' : `${level.toFixed(1)} dB`
                  })()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {objects.length > 0 && (
        <section>
          <h2>Objects</h2>
          <p className="sheet-small">Drawn for reference only. They do not block or absorb sound.</p>
          <table className="sheet-table">
            <thead>
              <tr>
                <th>Object</th>
                <th>Size</th>
                <th>Centre x</th>
                <th>Centre y</th>
              </tr>
            </thead>
            <tbody>
              {objects.map((o) => (
                <tr key={o.id}>
                  <td>{o.label}</td>
                  <td>
                    {o.widthM.toFixed(2)} m × {o.lengthM.toFixed(2)} m
                  </td>
                  <td>{o.x.toFixed(2)} m</td>
                  <td>{o.y.toFixed(2)} m</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section>
        <h2>Working</h2>
        <p className="sheet-small">
          Each answer shows the formula, then the numbers, then the result. Working is shown to 2
          decimal places; answers are rounded to 1 decimal place for dB and ms.
        </p>
        <WorkingBlock w={sheet.speed} />
      </section>

      {sheet.seats.length > 0 && (
        <section>
          <h2>Seats</h2>
          <p className="sheet-small">
            Levels at seated ear height ({SEAT_EAR_HEIGHT_M} m), same formula as for people. Row A is
            nearest the stage; seat 1 is on the left. Seats are drawn only; they do not block sound.
            For each block, the loudest and quietest seat are worked out in full.
          </p>
          {sheet.seats.map((bs) => (
            <div key={bs.block.id} className="sheet-listener">
              <h3>
                {bs.block.label}: {bs.block.rows} rows × {bs.block.seatsPerRow} seats ({bs.seatCount}{' '}
                seats), centred at ({bs.block.x.toFixed(2)} m, {bs.block.y.toFixed(2)} m)
              </h3>
              {bs.loudest && <SeatBlockWorking heading="Loudest seat" seat={bs.loudest} />}
              {bs.quietest && <SeatBlockWorking heading="Quietest seat" seat={bs.quietest} />}
              {!bs.loudest && <p>No speakers are on, so the seats have no level.</p>}
            </div>
          ))}
        </section>
      )}

      {sheet.listeners.map((ls) => (
        <section key={ls.listener.id} className="sheet-listener">
          <h3>
            Person {ls.listener.label} at ({ls.listener.x.toFixed(2)} m, {ls.listener.y.toFixed(2)}{' '}
            m)
          </h3>
          {ls.levels.map((w) => (
            <WorkingBlock key={w.title} w={w} />
          ))}
          {ls.total && <WorkingBlock w={ls.total} />}
          {ls.delays.map((w) => (
            <WorkingBlock key={w.title} w={w} />
          ))}
          {ls.notes.map((n) => (
            <p key={n} className="sheet-warning">
              Note: {n}
            </p>
          ))}
        </section>
      ))}

      {sheet.foldback.length > 0 && (
        <section>
          <h2>Foldback</h2>
          <p className="sheet-small">
            What the performer in front of each foldback wedge hears, at the distance set for that
            wedge. Not counted in any audience level.
          </p>
          {sheet.foldback.map((w) => (
            <WorkingBlock key={w.title} w={w} />
          ))}
        </section>
      )}

      <section>
        <h2>Amplifier power</h2>
        <p className="sheet-small">
          Target {targetDb} dB at every listener, plus {headroomDb} dB headroom. Each listener is
          covered by their nearest speaker; each speaker needs enough power, on its own, for the
          furthest listener it covers.
        </p>
        {sheet.power.length === 0 ? (
          <p>No speaker covers a person yet.</p>
        ) : (
          sheet.power.map((w) => <WorkingBlock key={w.title} w={w} />)
        )}
      </section>

      <section>
        <h2>Assumptions</h2>
        <ul>
          <li>
            No walls, reflections or reverb (free field). Real levels at the back of a room will be
            a little higher than these.
          </li>
          <li>
            Speakers radiate equally in all directions. Coverage angles are not used.
          </li>
          <li>
            Foldback monitors face the performers, so they are left out of every audience level,
            the seats, the power check and the delays. Only the level at the performer is worked
            out (below the audience workings).
          </li>
          <li>
            The room is a box with a flat floor. Heights (z) are measured from the floor, and
            distances are straight lines through the air: √(dx² + dy² + dz²).
          </li>
          <li>Objects in the room (stage, bar and so on) do not block or absorb sound.</li>
          <li>
            Levels from several speakers are added as power (incoherent sum), so two equal levels
            give +3 dB.
          </li>
          <li>
            Delay is measured from the nearest main speaker, plus the precedence offset. A delay is
            never negative.
          </li>
          <li>Speed of sound depends on air temperature: c = 331.3 + 0.606 × T.</li>
        </ul>
      </section>
    </article>
  )
}
