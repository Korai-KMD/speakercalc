import { Headphones, Layers, Plus, Printer, Ruler, Speaker, UserPlus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import exampleLibrary from '../data/speakers.example.json'
import { DEFAULT_OFFSET_MS } from './acoustics/acoustics'
import type { Point, Room } from './acoustics/geometry'
import { DelayPanel } from './components/DelayPanel'
import { LibraryPanel } from './components/LibraryPanel'
import { ListenerPanel } from './components/ListenerPanel'
import { ListeningTest } from './components/ListeningTest'
import { NumberField } from './components/NumberField'
import { ResultsPanel } from './components/ResultsPanel'
import { RoomView, type ItemKind, type Selection } from './components/RoomView'
import { SpeakerPanel } from './components/SpeakerPanel'
import { WorkedSheet } from './components/WorkedSheet'
import { delaysAtListener } from './model/delays'
import { buildLevelMap, LEVEL_BANDS } from './model/levelMap'
import { suggestionFromRoom } from './model/listeningTest'
import { mergeLibrary, parseLibrary, parseLibraryText, type SpeakerModel } from './model/library'
import { createListener, levelsAtListener, type Listener } from './model/listeners'
import {
  changeModel,
  createSpeaker,
  keepInsideRoom,
  type PlacedSpeaker,
  type SpeakerRole,
} from './model/speakers'

const MIN_ROOM_M = 1
const MAX_ROOM_M = 200
const MIN_TEMPERATURE_C = -20
const MAX_TEMPERATURE_C = 50

/** The made-up example models, so the app works before anything is imported. */
function startingLibrary(): SpeakerModel[] {
  const result = parseLibrary(exampleLibrary)
  if (!result.ok) throw new Error(`data/speakers.example.json is invalid: ${result.errors.join(' ')}`)
  return result.models
}

type ImportMessage = { kind: 'ok'; text: string } | { kind: 'error'; errors: string[] } | null

function App() {
  const [room, setRoom] = useState<Room>({ widthM: 20, lengthM: 30 })
  const [temperatureC, setTemperatureC] = useState(20)
  const [offsetMs, setOffsetMs] = useState(DEFAULT_OFFSET_MS)
  const [models, setModels] = useState<SpeakerModel[]>(startingLibrary)
  const [chosenModelId, setChosenModelId] = useState(() => models[0].id)
  const [importMessage, setImportMessage] = useState<ImportMessage>(null)
  const [speakers, setSpeakers] = useState<PlacedSpeaker[]>([])
  const [listeners, setListeners] = useState<Listener[]>([])
  const [selection, setSelection] = useState<Selection | null>(null)
  // The listener shown in the results. Stays put while you select speakers.
  const [activeListenerId, setActiveListenerId] = useState<string | null>(null)
  const [showLevelMap, setShowLevelMap] = useState(false)
  const [showListeningTest, setShowListeningTest] = useState(false)

  const selectedSpeaker =
    selection?.kind === 'speaker' ? (speakers.find((s) => s.id === selection.id) ?? null) : null
  const selectedListener =
    selection?.kind === 'listener' ? (listeners.find((l) => l.id === selection.id) ?? null) : null
  const activeListener = listeners.find((l) => l.id === activeListenerId) ?? null
  const levels = activeListener ? levelsAtListener(activeListener, speakers, models) : null
  const delays = activeListener
    ? delaysAtListener(activeListener, speakers, temperatureC, offsetMs)
    : null
  const levelMap = useMemo(
    () => (showLevelMap ? buildLevelMap(room, speakers, models) : null),
    [showLevelMap, room, speakers, models],
  )
  const suggestion = activeListener ? suggestionFromRoom(levels, delays, activeListener.label) : null

  function select(next: Selection | null) {
    setSelection(next)
    if (next?.kind === 'listener') setActiveListenerId(next.id)
  }

  function resizeRoom(changes: Partial<Room>) {
    const next = { ...room, ...changes }
    setRoom(next)
    setSpeakers((list) => keepInsideRoom(list, next))
    setListeners((list) => keepInsideRoom(list, next))
  }

  function addSpeaker(role: SpeakerRole) {
    const model = models.find((m) => m.id === chosenModelId) ?? models[0]
    const speaker = createSpeaker(speakers, role, model, room, crypto.randomUUID())
    setSpeakers([...speakers, speaker])
    select({ kind: 'speaker', id: speaker.id })
  }

  function addListener() {
    const listener = createListener(listeners, room, crypto.randomUUID())
    setListeners([...listeners, listener])
    select({ kind: 'listener', id: listener.id })
  }

  function updateSpeaker(id: string, changes: Partial<PlacedSpeaker>) {
    setSpeakers((list) => list.map((s) => (s.id === id ? { ...s, ...changes } : s)))
  }

  function updateListener(id: string, changes: Partial<Listener>) {
    setListeners((list) => list.map((l) => (l.id === id ? { ...l, ...changes } : l)))
  }

  function setSpeakerModel(id: string, modelId: string) {
    const model = models.find((m) => m.id === modelId)
    if (!model) return
    setSpeakers((list) => list.map((s) => (s.id === id ? changeModel(s, model) : s)))
  }

  function move(kind: ItemKind, id: string, position: Point) {
    if (kind === 'speaker') updateSpeaker(id, position)
    else updateListener(id, position)
  }

  function deleteItem(item: Selection) {
    if (item.kind === 'speaker') {
      setSpeakers((list) => list.filter((s) => s.id !== item.id))
    } else {
      setListeners((list) => list.filter((l) => l.id !== item.id))
      setActiveListenerId((current) => (current === item.id ? null : current))
    }
    setSelection(null)
  }

  async function importFile(file: File) {
    let text: string
    try {
      text = await file.text()
    } catch {
      setImportMessage({ kind: 'error', errors: [`Could not read "${file.name}".`] })
      return
    }
    const result = parseLibraryText(text)
    if (!result.ok) {
      setImportMessage({ kind: 'error', errors: result.errors })
      return
    }
    const merged = mergeLibrary(models, result.models)
    setModels(merged)
    // Speakers whose model was replaced must still fit its power rating.
    setSpeakers((list) =>
      list.map((s) => {
        const m = merged.find((x) => x.id === s.modelId)
        return m ? changeModel(s, m) : s
      }),
    )
    const n = result.models.length
    setImportMessage({
      kind: 'ok',
      text: `Imported ${n} speaker model${n === 1 ? '' : 's'} from "${file.name}".`,
    })
  }

  // Delete or Backspace removes the selected item, unless you are typing.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!selection || (e.key !== 'Delete' && e.key !== 'Backspace')) return
      const target = e.target as HTMLElement
      if (target.closest('input, select, textarea, button')) return
      e.preventDefault()
      deleteItem(selection)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selection])

  return (
    <>
      <div className="app screen-only">
        <header className="toolbar">
          <h1>
            <Speaker size={24} aria-hidden="true" /> Speaker Planner
          </h1>
          <div className="toolbar-actions">
            <button type="button" className="button primary" onClick={() => addSpeaker('main')}>
              <Plus size={16} aria-hidden="true" /> Add main speaker
            </button>
            <button type="button" className="button" onClick={() => addSpeaker('delay')}>
              <Plus size={16} aria-hidden="true" /> Add delay speaker
            </button>
            <button type="button" className="button" onClick={addListener}>
              <UserPlus size={16} aria-hidden="true" /> Add listener
            </button>
            <button
              type="button"
              className="button"
              aria-pressed={showLevelMap}
              onClick={() => setShowLevelMap(!showLevelMap)}
            >
              <Layers size={16} aria-hidden="true" /> Level map
            </button>
            <button
              type="button"
              className="button"
              aria-pressed={showListeningTest}
              onClick={() => setShowListeningTest(!showListeningTest)}
            >
              <Headphones size={16} aria-hidden="true" /> Listening test
            </button>
            <button type="button" className="button" onClick={() => window.print()}>
              <Printer size={16} aria-hidden="true" /> Print worked sheet
            </button>
          </div>
        </header>

        <div className="layout">
          <aside className="sidebar">
            <LibraryPanel
              models={models}
              chosenId={chosenModelId}
              onChoose={setChosenModelId}
              onImportFile={importFile}
              importMessage={importMessage}
              onDismissMessage={() => setImportMessage(null)}
            />
            {selectedListener ? (
              <ListenerPanel
                listener={selectedListener}
                room={room}
                onChange={(changes) => updateListener(selectedListener.id, changes)}
                onDelete={() => deleteItem({ kind: 'listener', id: selectedListener.id })}
              />
            ) : (
              <SpeakerPanel
                speaker={selectedSpeaker}
                models={models}
                room={room}
                onChange={(changes) => selectedSpeaker && updateSpeaker(selectedSpeaker.id, changes)}
                onChangeModel={(modelId) =>
                  selectedSpeaker && setSpeakerModel(selectedSpeaker.id, modelId)
                }
                onDelete={() =>
                  selectedSpeaker && deleteItem({ kind: 'speaker', id: selectedSpeaker.id })
                }
              />
            )}
          </aside>

          <div className="centre">
            <section className="panel room-panel">
              <div className="room-header">
                <h2>
                  <Ruler size={18} aria-hidden="true" /> Room
                </h2>
                <div className="field-row">
                  <NumberField
                    label="Width (m)"
                    value={room.widthM}
                    min={MIN_ROOM_M}
                    max={MAX_ROOM_M}
                    commitOnBlur
                    onChange={(widthM) => resizeRoom({ widthM })}
                  />
                  <NumberField
                    label="Length (m)"
                    value={room.lengthM}
                    min={MIN_ROOM_M}
                    max={MAX_ROOM_M}
                    commitOnBlur
                    onChange={(lengthM) => resizeRoom({ lengthM })}
                  />
                  <NumberField
                    label="Air temp (°C)"
                    value={temperatureC}
                    min={MIN_TEMPERATURE_C}
                    max={MAX_TEMPERATURE_C}
                    decimals={1}
                    onChange={setTemperatureC}
                  />
                </div>
              </div>

              <RoomView
                room={room}
                speakers={speakers}
                listeners={listeners}
                models={models}
                selection={selection}
                activeListenerId={activeListenerId}
                levelMap={levelMap}
                onSelect={select}
                onMove={move}
              />

              {speakers.length === 0 && (
                <p className="hint">The room is empty. Use “Add main speaker” to place your first one.</p>
              )}

              <ul className="legend">
                <li>
                  <svg viewBox="-1 -1 2 2" aria-hidden="true">
                    <rect className="legend-main" x={-0.7} y={-0.7} width={1.4} height={1.4} />
                  </svg>
                  Main speaker (red square)
                </li>
                <li>
                  <svg viewBox="-1 -1 2 2" aria-hidden="true">
                    <rect
                      className="legend-delay"
                      x={-0.6}
                      y={-0.6}
                      width={1.2}
                      height={1.2}
                      transform="rotate(45)"
                    />
                  </svg>
                  Delay speaker (dark diamond)
                </li>
                <li>
                  <svg viewBox="-1 -1 2 2" aria-hidden="true">
                    <circle className="legend-listener" r={0.6} strokeWidth={0.25} />
                  </svg>
                  Listener (green circle)
                </li>
              </ul>

              {levelMap && (
                <div className="map-legend">
                  <p className="map-legend-title">Level map (combined level, dB)</p>
                  <ul>
                    {LEVEL_BANDS.map((band, i) => (
                      <li key={band.label}>
                        <span className={`map-swatch band-${i}`} aria-hidden="true" />
                        {band.label}
                      </li>
                    ))}
                  </ul>
                  <p className="hint">
                    Each square shows the level at its centre. Same formula as the results panel; no
                    walls or reflections.
                  </p>
                </div>
              )}
            </section>
            {showListeningTest && <ListeningTest suggestion={suggestion} />}
          </div>

          <aside className="results sidebar">
            <ResultsPanel listener={activeListener} levels={levels} />
            <DelayPanel
              listener={activeListener}
              delays={delays}
              temperatureC={temperatureC}
              offsetMs={offsetMs}
              onOffsetChange={setOffsetMs}
            />
          </aside>
        </div>
      </div>
      <WorkedSheet
        room={room}
        speakers={speakers}
        listeners={listeners}
        models={models}
        temperatureC={temperatureC}
        offsetMs={offsetMs}
      />
    </>
  )
}

export default App
