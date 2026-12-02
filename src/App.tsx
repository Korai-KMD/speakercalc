import { Plus, Ruler, Speaker } from 'lucide-react'
import { useEffect, useState } from 'react'
import exampleLibrary from '../data/speakers.example.json'
import type { Point, Room } from './acoustics/geometry'
import { LibraryPanel } from './components/LibraryPanel'
import { NumberField } from './components/NumberField'
import { RoomView } from './components/RoomView'
import { SpeakerPanel } from './components/SpeakerPanel'
import { mergeLibrary, parseLibrary, parseLibraryText, type SpeakerModel } from './model/library'
import {
  changeModel,
  createSpeaker,
  keepInsideRoom,
  type PlacedSpeaker,
  type SpeakerRole,
} from './model/speakers'

const MIN_ROOM_M = 1
const MAX_ROOM_M = 200

/** The made-up example models, so the app works before anything is imported. */
function startingLibrary(): SpeakerModel[] {
  const result = parseLibrary(exampleLibrary)
  if (!result.ok) throw new Error(`data/speakers.example.json is invalid: ${result.errors.join(' ')}`)
  return result.models
}

type ImportMessage = { kind: 'ok'; text: string } | { kind: 'error'; errors: string[] } | null

function App() {
  const [room, setRoom] = useState<Room>({ widthM: 20, lengthM: 30 })
  const [models, setModels] = useState<SpeakerModel[]>(startingLibrary)
  const [chosenModelId, setChosenModelId] = useState(() => models[0].id)
  const [importMessage, setImportMessage] = useState<ImportMessage>(null)
  const [speakers, setSpeakers] = useState<PlacedSpeaker[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const selected = speakers.find((s) => s.id === selectedId) ?? null

  function resizeRoom(changes: Partial<Room>) {
    const next = { ...room, ...changes }
    setRoom(next)
    setSpeakers((list) => keepInsideRoom(list, next))
  }

  function addSpeaker(role: SpeakerRole) {
    const model = models.find((m) => m.id === chosenModelId) ?? models[0]
    const speaker = createSpeaker(speakers, role, model, room, crypto.randomUUID())
    setSpeakers([...speakers, speaker])
    setSelectedId(speaker.id)
  }

  function updateSpeaker(id: string, changes: Partial<PlacedSpeaker>) {
    setSpeakers((list) => list.map((s) => (s.id === id ? { ...s, ...changes } : s)))
  }

  function setSpeakerModel(id: string, modelId: string) {
    const model = models.find((m) => m.id === modelId)
    if (!model) return
    setSpeakers((list) => list.map((s) => (s.id === id ? changeModel(s, model) : s)))
  }

  function moveSpeaker(id: string, position: Point) {
    updateSpeaker(id, position)
  }

  function deleteSpeaker(id: string) {
    setSpeakers((list) => list.filter((s) => s.id !== id))
    setSelectedId(null)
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
    setImportMessage({ kind: 'ok', text: `Imported ${n} speaker model${n === 1 ? '' : 's'} from "${file.name}".` })
  }

  // Delete or Backspace removes the selected speaker, unless you are typing.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!selectedId || (e.key !== 'Delete' && e.key !== 'Backspace')) return
      const target = e.target as HTMLElement
      if (target.closest('input, select, textarea, button')) return
      e.preventDefault()
      deleteSpeaker(selectedId)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedId])

  return (
    <div className="app">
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
          <SpeakerPanel
            speaker={selected}
            models={models}
            room={room}
            onChange={(changes) => selected && updateSpeaker(selected.id, changes)}
            onChangeModel={(modelId) => selected && setSpeakerModel(selected.id, modelId)}
            onDelete={() => selected && deleteSpeaker(selected.id)}
          />
        </aside>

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
            </div>
          </div>

          <RoomView
            room={room}
            speakers={speakers}
            models={models}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onMove={moveSpeaker}
          />

          {speakers.length === 0 && (
            <p className="hint">The room is empty. Use “Add main speaker” to place your first one.</p>
          )}

          <ul className="legend">
            <li>
              <svg viewBox="-1 -1 2 2" aria-hidden="true">
                <rect className="speaker-main-swatch" x={-0.7} y={-0.7} width={1.4} height={1.4} />
              </svg>
              Main speaker (red square)
            </li>
            <li>
              <svg viewBox="-1 -1 2 2" aria-hidden="true">
                <rect
                  className="speaker-delay-swatch"
                  x={-0.6}
                  y={-0.6}
                  width={1.2}
                  height={1.2}
                  transform="rotate(45)"
                />
              </svg>
              Delay speaker (dark diamond)
            </li>
          </ul>
        </section>
      </div>
    </div>
  )
}

export default App
