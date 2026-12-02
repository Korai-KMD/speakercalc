import { Plus, Ruler, Speaker } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Point, Room } from './acoustics/geometry'
import { NumberField } from './components/NumberField'
import { RoomView } from './components/RoomView'
import { SpeakerPanel } from './components/SpeakerPanel'
import {
  createSpeaker,
  keepInsideRoom,
  type PlacedSpeaker,
  type SpeakerRole,
} from './model/speakers'

const MIN_ROOM_M = 1
const MAX_ROOM_M = 200

function App() {
  const [room, setRoom] = useState<Room>({ widthM: 20, lengthM: 30 })
  const [speakers, setSpeakers] = useState<PlacedSpeaker[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const selected = speakers.find((s) => s.id === selectedId) ?? null

  function resizeRoom(changes: Partial<Room>) {
    const next = { ...room, ...changes }
    setRoom(next)
    setSpeakers((list) => keepInsideRoom(list, next))
  }

  function addSpeaker(role: SpeakerRole) {
    const speaker = createSpeaker(speakers, role, room, crypto.randomUUID())
    setSpeakers([...speakers, speaker])
    setSelectedId(speaker.id)
  }

  function updateSpeaker(id: string, changes: Partial<PlacedSpeaker>) {
    setSpeakers((list) => list.map((s) => (s.id === id ? { ...s, ...changes } : s)))
  }

  function moveSpeaker(id: string, position: Point) {
    updateSpeaker(id, position)
  }

  function deleteSpeaker(id: string) {
    setSpeakers((list) => list.filter((s) => s.id !== id))
    setSelectedId(null)
  }

  // Delete or Backspace removes the selected speaker, unless you are typing.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!selectedId || (e.key !== 'Delete' && e.key !== 'Backspace')) return
      const target = e.target as HTMLElement
      if (target.closest('input, select, textarea')) return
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
        <aside>
          <SpeakerPanel
            speaker={selected}
            room={room}
            onChange={(changes) => selected && updateSpeaker(selected.id, changes)}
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
