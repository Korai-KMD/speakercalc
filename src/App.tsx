import {
  Armchair,
  Box,
  Headphones,
  Layers,
  ChevronDown,
  Plus,
  Printer,
  RectangleHorizontal,
  Redo2,
  Ruler,
  Sofa,
  Speaker,
  Undo2,
  UserPlus,
  UsersRound,
  X,
  Waves,
} from 'lucide-react'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import exampleLibrary from '../data/speakers.example.json'
import { DEFAULT_OFFSET_MS, speedOfSound } from './acoustics/acoustics'
import { clampToRoom, type Point, type Room } from './acoustics/geometry'
import { DelayPanel } from './components/DelayPanel'
import { LibraryPanel } from './components/LibraryPanel'
import { ListenerPanel } from './components/ListenerPanel'
import { SeatsPanel } from './components/SeatsPanel'
import { ListeningTest } from './components/ListeningTest'
import { ObjectPanel } from './components/ObjectPanel'
import { PowerPanel } from './components/PowerPanel'
import { NumberField } from './components/NumberField'
import { ResultsPanel } from './components/ResultsPanel'
import { RoomView, type ItemKind, type Selection } from './components/RoomView'
import { SpeakerPanel } from './components/SpeakerPanel'
import { WavesLayer, type WavesProps } from './components/WavesLayer'
import { useRunWaveClock, WaveClock } from './components/useWaveClock'
import { WavesPanel } from './components/WavesPanel'
import { WavesReport } from './components/WavesReport'
import { PeopleByRowPanel } from './components/PeopleByRowPanel'
import { peopleByRow } from './model/peopleByRow'
import { WorkedSheet } from './components/WorkedSheet'
import { alignInLineAndTime, setAllDelays } from './model/align'
import { delaysAtListener } from './model/delays'
import { performerLevel } from './model/foldback'
import { linkInfo, nearestMainTo, syncLinkedDelays } from './model/links'
import { record, redo, startHistory, undo } from './model/history'
import { buildLevelMap, LEVEL_BANDS } from './model/levelMap'
import { suggestionFromRoom } from './model/listeningTest'
import { mergeLibrary, parseLibrary, parseLibraryText, type SpeakerModel } from './model/library'
import {
  clearPlaced,
  MAX_CEILING_M,
  MAX_ROOM_M,
  MIN_CEILING_M,
  MIN_ROOM_M,
  placedCount,
  type Plan,
} from './model/plan'
import { planFromText, planToText, SAVE_KEY } from './model/savedPlan'
import {
  createListener,
  DEFAULT_EAR_HEIGHT_M,
  levelsAtListener,
  type Listener,
} from './model/listeners'
import { gridStepM, snapToGrid } from './model/grid'
import { copyListener, copyObject, copySeatBlock, copySpeaker, type Copied } from './model/copy'
import { createObject, keepObjectInside, type RoomObject } from './model/objects'
import {
  createSeatBlock,
  fillSeats,
  keepSeatsInside,
  MAX_ROWS,
  MAX_SEATS_PER_ROW,
  SEAT_EAR_HEIGHT_M,
  seatLevels,
  seatNear,
  sitEveryone,
  takenSeatIds,
  type SeatBlock,
  type SeatLevel,
} from './model/seats'
import { DEFAULT_HEADROOM_DB, DEFAULT_TARGET_DB, powerNeeds } from './model/power'
import {
  audienceSpeakers,
  changeModel,
  changeRole,
  createSpeaker,
  keepInsideRoom,
  type PlacedSpeaker,
  type SpeakerMount,
  type SpeakerRole,
} from './model/speakers'
import { arrivals, emitTimes } from './model/waves'
import { wavesReport } from './model/wavesReport'

/** The 3D view and its library are only downloaded the first time it is opened. */
const Room3D = lazy(() => import('./components/Room3D'))

const MIN_TEMPERATURE_C = -20
const MAX_TEMPERATURE_C = 50

/** The made-up example models, so the app works before anything is imported. */
function startingLibrary(): SpeakerModel[] {
  const result = parseLibrary(exampleLibrary)
  if (!result.ok) throw new Error(`data/speakers.example.json is invalid: ${result.errors.join(' ')}`)
  return result.models
}

type ImportMessage = { kind: 'ok'; text: string } | { kind: 'error'; errors: string[] } | null

const START_PLAN: Plan = {
  room: { widthM: 20, lengthM: 30, heightM: 8 },
  temperatureC: 20,
  offsetMs: DEFAULT_OFFSET_MS,
  targetDb: DEFAULT_TARGET_DB,
  headroomDb: DEFAULT_HEADROOM_DB,
  mapEarHeightM: DEFAULT_EAR_HEIGHT_M,
  speakers: [],
  listeners: [],
  objects: [],
  seats: [],
}

/** After any change, linked delay speakers get their delay recalculated (and broken links removed). */
function keepLinksInTime(p: Plan): Plan {
  const speakers = syncLinkedDelays(p.speakers, p.temperatureC, p.offsetMs)
  return speakers === p.speakers ? p : { ...p, speakers }
}

/** "3 Dec, 2:15 pm" */
const saveTimeText = (d: Date) =>
  d.toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

/**
 * What the app opens with: the plan saved in this browser (Cmd/Ctrl+S), or the
 * starting plan if there is none. A damaged save is ignored, with a message.
 */
function openSavedPlan(): { plan: Plan; models: SpeakerModel[]; notice: string | null } {
  const fresh = { plan: START_PLAN, models: startingLibrary(), notice: null }
  let saved: string | null = null
  try {
    saved = localStorage.getItem(SAVE_KEY)
  } catch {
    return fresh // the browser is blocking storage
  }
  if (!saved) return fresh
  const result = planFromText(saved)
  if (!result.ok) {
    const more = result.problems.length > 1 ? ` and ${result.problems.length - 1} more problems` : ''
    return {
      ...fresh,
      notice: `Your saved plan couldn't be opened (${result.problems[0]}${more}), so the app started with an empty room.`,
    }
  }
  return {
    plan: keepLinksInTime(result.plan),
    models: mergeLibrary(fresh.models, result.models),
    notice: `Opened your saved plan from ${saveTimeText(result.savedAt)}.`,
  }
}

/** Arrow keys move the selected item this far; with Shift, NUDGE_BIG_M. */
const NUDGE_M = 0.1
const NUDGE_BIG_M = 1

/** True when the key press is meant for a text box or menu, not the room. */
/** People who ask their system for less motion don't get animation that starts by itself. */
const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function isTyping(e: KeyboardEvent): boolean {
  return (e.target as HTMLElement).closest('input, select, textarea') !== null
}

function App() {
  // Opened once: the plan saved in this browser, or the starting plan.
  const [opened] = useState(openSavedPlan)
  const [history, setHistory] = useState(() => startHistory(opened.plan))
  const plan = history.present
  const {
    room,
    temperatureC,
    offsetMs,
    targetDb,
    headroomDb,
    mapEarHeightM,
    speakers,
    listeners,
    objects,
    seats,
  } = plan
  const [models, setModels] = useState<SpeakerModel[]>(opened.models)
  const [chosenModelId, setChosenModelId] = useState(() => models[0].id)
  const [importMessage, setImportMessage] = useState<ImportMessage>(null)
  const [selection, setSelection] = useState<Selection | null>(null)
  // The listener shown in the results. Stays put while you select speakers.
  const [activeListenerId, setActiveListenerId] = useState<string | null>(null)
  const [showLevelMap, setShowLevelMap] = useState(false)
  const [showListeningTest, setShowListeningTest] = useState(false)
  const [showWaves, setShowWaves] = useState(false)
  const [show3d, setShow3d] = useState(false)
  // W turns the flash on people (when a sound wave reaches them) off or on.
  const [showFlash, setShowFlash] = useState(true)
  // L turns grid lock on or off: dragged and nudged items land on grid points.
  const [gridLock, setGridLock] = useState(false)
  // A short message after "Sit everyone down" or "Fill seats with people".
  const [notice, setNotice] = useState<string | null>(opened.notice)
  // What Cmd/Ctrl+C copied, for Cmd/Ctrl+V to paste (kept inside the app only).
  const [clipboard, setClipboard] = useState<Copied | null>(null)
  // The last item clicked (or added); Cmd/Ctrl+C copies it even after clicking the empty floor.
  const [lastPicked, setLastPicked] = useState<Selection | null>(null)
  const [wavesPlaying, setWavesPlaying] = useState(false)
  const [slowdown, setSlowdown] = useState(100)
  const [wavesUseDelays, setWavesUseDelays] = useState(true)
  const [wavesRestart, setWavesRestart] = useState(0)

  const selectedSpeaker =
    selection?.kind === 'speaker' ? (speakers.find((s) => s.id === selection.id) ?? null) : null
  const selectedListener =
    selection?.kind === 'listener' ? (listeners.find((l) => l.id === selection.id) ?? null) : null
  const selectedObject =
    selection?.kind === 'object' ? (objects.find((o) => o.id === selection.id) ?? null) : null
  const selectedSeats =
    selection?.kind === 'seats' ? (seats.find((b) => b.id === selection.id) ?? null) : null
  const activeListener = listeners.find((l) => l.id === activeListenerId) ?? null
  // What the audience hears: every audience calculation below leaves out muted speakers
  // (switched off) and foldback wedges (they face the performers).
  const audience = useMemo(() => audienceSpeakers(speakers), [speakers])
  const levels = activeListener ? levelsAtListener(activeListener, audience, models) : null
  // What every person hears, and the level at every seat, for the labels and chair colours.
  const personLevels = useMemo(
    () => new Map(listeners.map((l) => [l.id, levelsAtListener(l, audience, models).totalDb])),
    [listeners, audience, models],
  )
  // People summed up by the row they sit in, for the People by row panel.
  const rowGroups = useMemo(() => peopleByRow(listeners, seats, personLevels), [listeners, seats, personLevels])
  const seatLevelsByBlock = useMemo(
    () => new Map<string, SeatLevel[]>(seats.map((b) => [b.id, seatLevels(b, audience, models)])),
    [seats, audience, models],
  )
  const delays = activeListener
    ? delaysAtListener(activeListener, audience, temperatureC, offsetMs)
    : null
  const levelMap = useMemo(
    () => (showLevelMap ? buildLevelMap(room, audience, models, mapEarHeightM) : null),
    [showLevelMap, room, audience, models, mapEarHeightM],
  )
  const speedMps = speedOfSound(temperatureC)
  const emit = useMemo(() => emitTimes(audience, wavesUseDelays), [audience, wavesUseDelays])
  const listenerArrivals = activeListener
    ? arrivals(activeListener, audience, models, emit, speedMps)
    : []
  const powerRows = powerNeeds(audience, listeners, models, targetDb, headroomDb)
  // The same sound-wave settings drive the flat rings and the 3D bubbles.
  // One sound-wave clock for the rings, the 3D bubbles and the report.
  const [waveClock] = useState(() => new WaveClock())
  const clockSettings = {
    clock: waveClock,
    room,
    emit,
    speedMps,
    slowdown,
    playing: showWaves && wavesPlaying,
    restartKey: wavesRestart,
  }
  useRunWaveClock(clockSettings)
  const waves: WavesProps | null = showWaves
    ? { ...clockSettings, speakers: audience, listeners, models, showFlash }
    : null
  // The report beside the room while the waves play: what everyone hears.
  const report = useMemo(
    () =>
      showWaves ? wavesReport(listeners, audience, models, emit, speedMps, temperatureC, offsetMs) : null,
    [showWaves, listeners, audience, models, emit, speedMps, temperatureC, offsetMs],
  )
  const suggestion = activeListener ? suggestionFromRoom(levels, delays, activeListener.label) : null

  /**
   * Change the plan and record it for undo. Changes with the same group in
   * quick succession (a drag, typing in one box) are one undo step.
   */
  function change(group: string | null, update: (p: Plan) => Plan) {
    const now = Date.now()
    setHistory((h) => record(h, keepLinksInTime(update(h.present)), group, now))
  }

  const setSpeakers = (group: string | null, update: (list: PlacedSpeaker[]) => PlacedSpeaker[]) =>
    change(group, (p) => ({ ...p, speakers: update(p.speakers) }))
  const setListeners = (group: string | null, update: (list: Listener[]) => Listener[]) =>
    change(group, (p) => ({ ...p, listeners: update(p.listeners) }))
  const setObjects = (group: string | null, update: (list: RoomObject[]) => RoomObject[]) =>
    change(group, (p) => ({ ...p, objects: update(p.objects) }))
  const setSeats = (group: string | null, update: (list: SeatBlock[]) => SeatBlock[]) =>
    change(group, (p) => ({ ...p, seats: update(p.seats) }))

  function select(next: Selection | null) {
    setSelection(next)
    if (next) setLastPicked(next)
    if (next?.kind === 'listener') setActiveListenerId(next.id)
  }

  /**
   * Clicking an item in the room (flat or 3D). It takes the keyboard away from any text box
   * and clears highlighted page text, so the next key press (Cmd/Ctrl+C, Delete, arrows)
   * acts on the item just clicked.
   */
  function clickItem(next: Selection | null) {
    if (next) {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      window.getSelection()?.removeAllRanges()
    }
    select(next)
  }

  function resizeRoom(changes: Partial<Room>) {
    change('room', (p) => {
      const next = { ...p.room, ...changes }
      return {
        ...p,
        room: next,
        speakers: keepInsideRoom(p.speakers, next),
        listeners: keepInsideRoom(p.listeners, next),
        objects: p.objects.map((o) => keepObjectInside(o, next)),
        seats: p.seats.map((b) => keepSeatsInside(b, next)),
        mapEarHeightM: Math.min(p.mapEarHeightM, next.heightM),
      }
    })
  }

  const addMenu = useRef<HTMLDetailsElement>(null)

  function addSpeaker(role: SpeakerRole, mount: SpeakerMount = 'stand') {
    const model = models.find((m) => m.id === chosenModelId) ?? models[0]
    const speaker = createSpeaker(speakers, role, model, room, crypto.randomUUID(), mount)
    setSpeakers(null, (list) => [...list, speaker])
    select({ kind: 'speaker', id: speaker.id })
    if (addMenu.current) addMenu.current.open = false
  }

  function addListener() {
    const listener = createListener(listeners, room, crypto.randomUUID())
    setListeners(null, (list) => [...list, listener])
    select({ kind: 'listener', id: listener.id })
  }

  function addObject() {
    const obj = createObject(objects, room, crypto.randomUUID())
    setObjects(null, (list) => [...list, obj])
    select({ kind: 'object', id: obj.id })
  }

  /** Cmd/Ctrl+S: save the whole plan (and its speaker models) in this browser. */
  function savePlan() {
    const now = new Date()
    try {
      localStorage.setItem(SAVE_KEY, planToText(plan, models, now))
      setNotice(`Saved at ${saveTimeText(now)}. It opens again next time you open the app.`)
    } catch {
      setNotice("Couldn't save: this browser is blocking storage for this page.")
    }
  }

  /** Cmd/Ctrl+D: delete every speaker, person, object and seat block. One undo step. */
  function deleteEverything() {
    if (placedCount(plan) === 0) {
      setNotice('There is nothing placed in the room to delete.')
      return
    }
    change(null, clearPlaced)
    setSelection(null)
    setNotice('Deleted everything you placed. Press Cmd/Ctrl+Z to bring it back.')
  }

  /** Cmd/Ctrl+C: remember the last item clicked. Returns false if there is none (or it was deleted). */
  function copySelected(): boolean {
    const target = selection ?? lastPicked
    if (!target) return false
    const { kind, id } = target
    let copied: Copied | null = null
    if (kind === 'speaker') {
      const item = speakers.find((s) => s.id === id)
      if (item) copied = { kind, item }
    } else if (kind === 'listener') {
      const item = listeners.find((l) => l.id === id)
      if (item) copied = { kind, item }
    } else if (kind === 'object') {
      const item = objects.find((o) => o.id === id)
      if (item) copied = { kind, item }
    } else {
      const item = seats.find((b) => b.id === id)
      if (item) copied = { kind, item }
    }
    if (!copied) return false
    setClipboard(copied)
    setNotice(`Copied ${copied.item.label || copied.kind}.`)
    return true
  }

  /**
   * Cmd/Ctrl+V: add a copy of what was copied, a little to the right of and above it, and
   * select it. The copy becomes the next thing to paste, so pasting again makes a row.
   * One undo step.
   */
  function paste() {
    if (!clipboard) return
    const id = crypto.randomUUID()
    let pasted: Copied
    if (clipboard.kind === 'speaker') {
      const item = copySpeaker(clipboard.item, speakers, room, id)
      setSpeakers(null, (list) => [...list, item])
      pasted = { kind: 'speaker', item }
    } else if (clipboard.kind === 'listener') {
      const item = copyListener(clipboard.item, listeners, room, id)
      setListeners(null, (list) => [...list, item])
      pasted = { kind: 'listener', item }
    } else if (clipboard.kind === 'object') {
      const item = copyObject(clipboard.item, room, id)
      setObjects(null, (list) => [...list, item])
      pasted = { kind: 'object', item }
    } else {
      const item = copySeatBlock(clipboard.item, seats, room, id)
      setSeats(null, (list) => [...list, item])
      pasted = { kind: 'seats', item }
    }
    setClipboard(pasted)
    select({ kind: pasted.kind, id })
    setNotice(`Pasted ${pasted.item.label || pasted.kind}.`)
  }

  function addSeats() {
    const block = createSeatBlock(seats, room, crypto.randomUUID())
    setSeats(null, (list) => [...list, block])
    select({ kind: 'seats', id: block.id })
  }

  const seatCount = seats.reduce((n, b) => n + b.rows * b.seatsPerRow, 0)
  const freeSeats = seatCount - takenSeatIds(listeners, seats).size

  /** Everyone not in a seat walks to the nearest free one and sits down. One undo step. */
  function sitEveryoneDown() {
    const result = sitEveryone(listeners, seats)
    setListeners(null, () => result.listeners)
    const plural = (n: number) => (n === 1 ? '1 person' : `${n} people`)
    setNotice(
      result.unseated > 0
        ? `${plural(result.unseated)} had no free seat and stayed where they were. Add more seats to sit everyone down.`
        : 'Everyone is sitting down.',
    )
  }

  /** A new seated person in every empty chair. One undo step. */
  function fillSeatsWithPeople() {
    const before = listeners.length
    const all = fillSeats(listeners, seats, () => crypto.randomUUID())
    setListeners(null, () => all)
    const added = all.length - before
    setNotice(
      `Added ${added} ${added === 1 ? 'person' : 'people'}, one in every empty seat. Ctrl+Z removes them again.`,
    )
  }

  /** Change a block of seats, keeping every chair inside the room. */
  function updateSeats(id: string, changes: Partial<SeatBlock>, group: string) {
    setSeats(group, (list) =>
      list.map((b) => (b.id === id ? keepSeatsInside({ ...b, ...changes }, room) : b)),
    )
  }

  /** Change an object, keeping all of it inside the room. */
  function updateObject(id: string, changes: Partial<RoomObject>, group: string) {
    setObjects(group, (list) =>
      list.map((o) => (o.id === id ? keepObjectInside({ ...o, ...changes }, room) : o)),
    )
  }

  function updateSpeaker(id: string, changes: Partial<PlacedSpeaker>, group: string) {
    setSpeakers(group, (list) => list.map((s) => (s.id === id ? { ...s, ...changes } : s)))
  }

  function updateListener(id: string, changes: Partial<Listener>, group: string) {
    setListeners(group, (list) => list.map((l) => (l.id === id ? { ...l, ...changes } : l)))
  }

  /** The group for editing fields of one item: typing in one box is one undo step. */
  const editGroup = (id: string, changes: object) => `edit:${id}:${Object.keys(changes).join(',')}`

  function setSpeakerModel(id: string, modelId: string) {
    const model = models.find((m) => m.id === modelId)
    if (!model) return
    setSpeakers(null, (list) => list.map((s) => (s.id === id ? changeModel(s, model) : s)))
  }

  function move(kind: ItemKind, id: string, position: Point, group = `move:${id}`) {
    if (kind === 'speaker') updateSpeaker(id, position, group)
    else if (kind === 'listener') updateListener(id, position, group)
    else if (kind === 'seats') updateSeats(id, position, group)
    else updateObject(id, position, group)
  }

  /** Dragging in the room. A person dropped on a chair sits in it (centred, seated ear height). */
  function drag(kind: ItemKind, id: string, position: Point) {
    // A free chair nearby wins over the grid: the person sits in it.
    // Only a free chair: not one someone else is already sitting in.
    const others = listeners.filter((l) => l.id !== id)
    const seat = kind === 'listener' ? seatNear(position, seats, takenSeatIds(others, seats)) : null
    if (seat) updateListener(id, { x: seat.x, y: seat.y, z: SEAT_EAR_HEIGHT_M }, `move:${id}`)
    else move(kind, id, gridLock ? snapToGrid(position, gridStepM(room), room) : position)
  }

  /** Move the selected item with the arrow keys, keeping it inside the room. */
  function nudge(item: Selection, dx: number, dy: number) {
    const lists = { speaker: speakers, listener: listeners, object: objects, seats }
    const list: readonly (Point & { id: string })[] = lists[item.kind]
    const current = list.find((i) => i.id === item.id)
    if (!current) return
    const moved = clampToRoom({ x: current.x + dx, y: current.y + dy }, room)
    const p = gridLock ? snapToGrid(moved, gridStepM(room), room) : moved
    move(item.kind, item.id, p, `nudge:${item.id}`)
  }

  /** Move a delay speaker into line with the nearest main and set its delay, for the active listener. */
  function alignSpeaker(id: string) {
    // Measure from the speaker's own main: the linked one if it has one, else the nearest.
    const main = delays?.rows.find((r) => r.speaker.id === id)?.main
    const speaker = speakers.find((s) => s.id === id)
    if (!activeListener || !main || !speaker) return
    const aligned = alignInLineAndTime(speaker, main, activeListener, temperatureC, offsetMs)
    updateSpeaker(id, aligned, `align:${id}`)
    select({ kind: 'speaker', id })
  }

  /** Link a delay speaker to the nearest main speaker, which sets its delay and keeps it in time. */
  function autoAlign(id: string) {
    const speaker = speakers.find((s) => s.id === id)
    const main = speaker && nearestMainTo(speaker, audience)
    if (!speaker || speaker.role !== 'delay' || !main) return
    updateSpeaker(id, { linkedMainId: main.id }, `link:${id}`)
    select({ kind: 'speaker', id })
  }

  /** Switch a speaker off or back on. It keeps all its settings either way. */
  function toggleMute(id: string) {
    // No group: every mute or unmute is its own undo step.
    setSpeakers(null, (list) => list.map((s) => (s.id === id ? { ...s, muted: !s.muted } : s)))
  }

  function setDelaysForListener() {
    if (delays) setSpeakers(null, (list) => setAllDelays(list, delays))
  }

  function deleteItem(item: Selection) {
    if (item.kind === 'speaker') {
      setSpeakers(null, (list) => list.filter((s) => s.id !== item.id))
    } else if (item.kind === 'object') {
      setObjects(null, (list) => list.filter((o) => o.id !== item.id))
    } else if (item.kind === 'seats') {
      setSeats(null, (list) => list.filter((b) => b.id !== item.id))
    } else {
      setListeners(null, (list) => list.filter((l) => l.id !== item.id))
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
    setSpeakers(null, (list) =>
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

  // Cmd/Ctrl+S asks for a save; it happens after the next update, so a value just typed in a
  // box (committed when the box loses focus) is saved too.
  const [saveRequest, setSaveRequest] = useState(0)
  useEffect(() => {
    if (saveRequest > 0) savePlan()
    // Only when a save is asked for, not on every change to the plan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveRequest])

  // Keyboard: undo/redo, Delete, and arrow keys to nudge. Text boxes keep their own keys.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const mod = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()
      // Save and delete-everything work even from a text box: leaving the box first keeps
      // what was typed in it, and stops the browser's own Save page / Bookmark.
      if (mod && (key === 's' || key === 'd')) {
        e.preventDefault()
        if (isTyping(e) && e.target instanceof HTMLElement) e.target.blur()
        if (key === 's') setSaveRequest((n) => n + 1)
        else deleteEverything()
        return
      }
      if (isTyping(e)) return
      if (mod && key === 'z') {
        e.preventDefault()
        setHistory((h) => (e.shiftKey ? redo(h) : undo(h)))
        return
      }
      if (mod && key === 'y') {
        e.preventDefault()
        setHistory(redo)
        return
      }
      // Copy and paste room items. If text on the page is highlighted, the browser copies that instead.
      if (mod && key === 'c' && !window.getSelection()?.toString()) {
        if (copySelected()) e.preventDefault()
        return
      }
      if (mod && key === 'v' && clipboard) {
        e.preventDefault()
        paste()
        return
      }
      if (key === 'w' && !mod) {
        e.preventDefault()
        setShowFlash((on) => !on)
        return
      }
      if (key === 'l' && !mod) {
        e.preventDefault()
        setGridLock((on) => !on)
        return
      }
      if (!selection) return
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        deleteItem(selection)
        return
      }
      if (key === 'm' && !mod && selection.kind === 'speaker') {
        e.preventDefault()
        toggleMute(selection.id)
        return
      }
      // With grid lock on, the arrows move one grid step at a time.
      const step = gridLock ? gridStepM(room) : e.shiftKey ? NUDGE_BIG_M : NUDGE_M
      const arrows: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, step], // up the screen is further along the room (y runs up)
        ArrowDown: [0, -step],
      }
      const d = arrows[e.key]
      if (d) {
        e.preventDefault()
        nudge(selection, d[0], d[1])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <>
      <div className="app screen-only">
        <header className="toolbar">
          <h1>
            <Speaker size={24} aria-hidden="true" /> Speaker Planner
          </h1>
          <div className="toolbar-actions">
            <button
              type="button"
              className="button"
              disabled={history.past.length === 0}
              onClick={() => setHistory(undo)}
              title="Undo (Ctrl+Z)"
            >
              <Undo2 size={16} aria-hidden="true" /> Undo
            </button>
            <button
              type="button"
              className="button"
              disabled={history.future.length === 0}
              onClick={() => setHistory(redo)}
              title="Redo (Ctrl+Shift+Z)"
            >
              <Redo2 size={16} aria-hidden="true" /> Redo
            </button>
            <details className="add-menu" ref={addMenu}>
              <summary className="button primary">
                <Plus size={16} aria-hidden="true" /> Add speaker
                <ChevronDown size={14} aria-hidden="true" />
              </summary>
              <div className="add-menu-list">
                <button type="button" className="button" onClick={() => addSpeaker('main')}>
                  Main stand
                </button>
                <button type="button" className="button" onClick={() => addSpeaker('main', 'hung')}>
                  Main hung
                </button>
                <button type="button" className="button" onClick={() => addSpeaker('delay')}>
                  Delay stand
                </button>
                <button type="button" className="button" onClick={() => addSpeaker('delay', 'hung')}>
                  Delay hung
                </button>
                <button type="button" className="button" onClick={() => addSpeaker('foldback')}>
                  Foldback speakers <span className="library-detail">wedge facing the performers</span>
                </button>
              </div>
            </details>
            <button type="button" className="button" onClick={addListener}>
              <UserPlus size={16} aria-hidden="true" /> Add person
            </button>
            <button type="button" className="button" onClick={addSeats}>
              <Armchair size={16} aria-hidden="true" /> Add seats
            </button>
            <button
              type="button"
              className="button"
              disabled={listeners.length === 0 || seatCount === 0}
              onClick={sitEveryoneDown}
              title="Everyone walks to the nearest empty seat and sits down"
            >
              <Sofa size={16} aria-hidden="true" /> Sit everyone down
            </button>
            <button
              type="button"
              className="button"
              disabled={freeSeats === 0}
              onClick={fillSeatsWithPeople}
              title={`Put a new person in every empty seat (${freeSeats} empty)`}
            >
              <UsersRound size={16} aria-hidden="true" /> Fill seats with people
            </button>
            <button type="button" className="button" onClick={addObject}>
              <RectangleHorizontal size={16} aria-hidden="true" /> Add object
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
            <button
              type="button"
              className="button"
              aria-pressed={showWaves}
              onClick={() => {
                setShowWaves(!showWaves)
                setWavesRestart((n) => n + 1) // start the waves from the beginning each time
                setWavesPlaying(!showWaves && !prefersReducedMotion())
                setWavesRestart((n) => n + 1)
              }}
            >
              <Waves size={16} aria-hidden="true" /> Sound waves
            </button>
            <button
              type="button"
              className="button"
              aria-pressed={show3d}
              onClick={() => setShow3d(!show3d)}
            >
              <Box size={16} aria-hidden="true" /> 3D view
            </button>
            <button type="button" className="button" onClick={() => window.print()}>
              <Printer size={16} aria-hidden="true" /> Print worked sheet
            </button>
          </div>
        </header>

        {notice && (
          <p className="notice" role="status">
            {notice}
            <button
              type="button"
              className="button small"
              onClick={() => setNotice(null)}
              aria-label="Close message"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </p>
        )}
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
            {selectedSeats ? (
              <SeatsPanel
                block={selectedSeats}
                levels={seatLevelsByBlock.get(selectedSeats.id) ?? []}
                room={room}
                onChange={(changes) =>
                  updateSeats(selectedSeats.id, changes, editGroup(selectedSeats.id, changes))
                }
                onDelete={() => deleteItem({ kind: 'seats', id: selectedSeats.id })}
              />
            ) : selectedObject ? (
              <ObjectPanel
                object={selectedObject}
                room={room}
                onChange={(changes) =>
                  updateObject(selectedObject.id, changes, editGroup(selectedObject.id, changes))
                }
                onDelete={() => deleteItem({ kind: 'object', id: selectedObject.id })}
              />
            ) : selectedListener ? (
              <ListenerPanel
                listener={selectedListener}
                room={room}
                levelDb={personLevels.get(selectedListener.id) ?? null}
                onChange={(changes) =>
                  updateListener(selectedListener.id, changes, editGroup(selectedListener.id, changes))
                }
                onDelete={() => deleteItem({ kind: 'listener', id: selectedListener.id })}
              />
            ) : (
              <SpeakerPanel
                speaker={selectedSpeaker}
                models={models}
                room={room}
                onChange={(changes) => {
                  if (!selectedSpeaker) return
                  const { role, ...rest } = changes
                  // A new role gets a new name to match (M2 → D1, and so on).
                  if (role && role !== selectedSpeaker.role) {
                    setSpeakers(null, (list) =>
                      list.map((s) => (s.id === selectedSpeaker.id ? changeRole(s, role, list) : s)),
                    )
                  }
                  if (Object.keys(rest).length > 0) {
                    updateSpeaker(selectedSpeaker.id, rest, editGroup(selectedSpeaker.id, rest))
                  }
                }}
                onChangeModel={(modelId) =>
                  selectedSpeaker && setSpeakerModel(selectedSpeaker.id, modelId)
                }
                onDelete={() =>
                  selectedSpeaker && deleteItem({ kind: 'speaker', id: selectedSpeaker.id })
                }
                mains={speakers.filter((sp) => sp.role === 'main')}
                link={
                  selectedSpeaker
                    ? linkInfo(selectedSpeaker, speakers, temperatureC, offsetMs)
                    : null
                }
                autoAlignTo={selectedSpeaker ? nearestMainTo(selectedSpeaker, audience) : null}
                speedMps={speedMps}
                offsetMs={offsetMs}
                onLink={(mainId) =>
                  selectedSpeaker &&
                  updateSpeaker(selectedSpeaker.id, { linkedMainId: mainId }, `link:${selectedSpeaker.id}`)
                }
                onAutoAlign={() => selectedSpeaker && autoAlign(selectedSpeaker.id)}
                onToggleMute={() => selectedSpeaker && toggleMute(selectedSpeaker.id)}
                performer={
                  selectedSpeaker?.role === 'foldback' ? performerLevel(selectedSpeaker, models) : null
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
                    label="Ceiling (m)"
                    value={room.heightM}
                    min={MIN_CEILING_M}
                    max={MAX_CEILING_M}
                    commitOnBlur
                    onChange={(heightM) => resizeRoom({ heightM })}
                  />
                  <NumberField
                    label="Air temp (°C)"
                    value={temperatureC}
                    min={MIN_TEMPERATURE_C}
                    max={MAX_TEMPERATURE_C}
                    decimals={1}
                    onChange={(t) => change('temperature', (p) => ({ ...p, temperatureC: t }))}
                  />
                </div>
                {/* Only while a block of seats is selected: its size, like the room size above. */}
                {selectedSeats && (
                  <div className="field-row seat-size-row">
                    <span className="seat-size-name">{selectedSeats.label || 'Seats'}</span>
                    <NumberField
                      label="Rows"
                      value={selectedSeats.rows}
                      min={1}
                      max={MAX_ROWS}
                      decimals={0}
                      commitOnBlur
                      onChange={(rows) =>
                        updateSeats(selectedSeats.id, { rows: Math.round(rows) }, `rows:${selectedSeats.id}`)
                      }
                    />
                    <NumberField
                      label="Seats per row"
                      value={selectedSeats.seatsPerRow}
                      min={1}
                      max={MAX_SEATS_PER_ROW}
                      decimals={0}
                      commitOnBlur
                      onChange={(n) =>
                        updateSeats(
                          selectedSeats.id,
                          { seatsPerRow: Math.round(n) },
                          `seatsPerRow:${selectedSeats.id}`,
                        )
                      }
                    />
                    <span className="seat-size-total">
                      = {selectedSeats.rows * selectedSeats.seatsPerRow} seats
                    </span>
                  </div>
                )}
              </div>

              {show3d ? (
                <Suspense fallback={<p className="hint">Loading the 3D view…</p>}>
                  <Room3D
                    room={room}
                    speakers={speakers}
                    listeners={listeners}
                    objects={objects}
                    seatBlocks={seats}
                    seatLevels={seatLevelsByBlock}
                    personLevels={personLevels}
                    selection={selection}
                    activeListenerId={activeListenerId}
                    onSelect={clickItem}
                    waves={waves}
                  />
                  {showLevelMap && (
                    <p className="hint">
                      The level map shows in the flat view. Click “3D view” again to go back to it.
                    </p>
                  )}
                </Suspense>
              ) : (
                <RoomView
                  room={room}
                  speakers={speakers}
                  listeners={listeners}
                  objects={objects}
                  seatBlocks={seats}
                  seatLevels={seatLevelsByBlock}
                  personLevels={personLevels}
                  models={models}
                  selection={selection}
                  activeListenerId={activeListenerId}
                  levelMap={levelMap}
                  gridLocked={gridLock}
                  overlay={waves ? <WavesLayer {...waves} /> : null}
                  onAutoAlign={autoAlign}
                  onSelect={clickItem}
                  onMove={drag}
                />
              )}

              {speakers.length === 0 && (
                <p className="hint">The room is empty. Use “Add speaker” to place your first one.</p>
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
                    <polygon className="legend-foldback" points="-0.75,-0.45 0.75,-0.45 0,0.6" />
                  </svg>
                  Foldback monitor (purple wedge; not counted for the audience)
                </li>
                <li>
                  <svg viewBox="-1 -1 2 2" aria-hidden="true">
                    <rect className="legend-main" x={-0.45} y={-0.45} width={0.9} height={0.9} />
                    <circle className="legend-hung" r={0.85} strokeWidth={0.12} strokeDasharray="0.25 0.18" />
                  </svg>
                  Hung from the ceiling (dashed ring)
                </li>
                <li>
                  <svg viewBox="-1 -1 2 2" aria-hidden="true">
                    <ellipse className="legend-listener" rx={0.75} ry={0.4} strokeWidth={0.15} />
                    <circle className="legend-listener" r={0.32} strokeWidth={0.12} />
                  </svg>
                  Person (green figure; the number is the level they hear, in dB. Point at or click them for more)
                </li>
                <li>
                  <svg viewBox="-1 -1 2 2" aria-hidden="true">
                    <rect className="seat-chair band-2" x={-0.6} y={-0.45} width={1.2} height={0.9} rx={0.2} strokeWidth={0.08} />
                  </svg>
                  Seat (coloured by level)
                </li>
                <li>
                  <svg viewBox="-1 -1 2 2" aria-hidden="true">
                    <rect
                      className="legend-object"
                      x={-0.8}
                      y={-0.5}
                      width={1.6}
                      height={1}
                      strokeWidth={0.15}
                    />
                  </svg>
                  Object (grey box, drawn only)
                </li>
              </ul>

              {(levelMap || seats.length > 0 || listeners.length > 0) && (
                <div className="map-legend">
                  <p className="map-legend-title">
                    Level colours (combined level, dB){levelMap ? ': map, seats and people' : ''}
                  </p>
                  <ul>
                    {LEVEL_BANDS.map((band, i) => (
                      <li key={band.label}>
                        <span className={`map-swatch band-${i}`} aria-hidden="true" />
                        {band.label}
                      </li>
                    ))}
                  </ul>
                  {levelMap && (
                  <>
                  <NumberField
                    label="Map ear height (m)"
                    value={mapEarHeightM}
                    min={0}
                    max={room.heightM}
                    step={0.1}
                    decimals={2}
                    onChange={(h) => change('map-height', (p) => ({ ...p, mapEarHeightM: h }))}
                  />
                  <p className="hint">
                    Each square shows the level at its centre, {mapEarHeightM} m above the floor
                    (1.2 m is a seated ear, 1.7 m standing). Same formula as the results panel; no
                    walls or reflections.
                  </p>
                  </>
                  )}
                </div>
              )}
            </section>
            {showWaves && (
              <WavesPanel
                playing={wavesPlaying}
                onPlayPause={() => setWavesPlaying(!wavesPlaying)}
                onRestart={() => setWavesRestart((n) => n + 1)}
                slowdown={slowdown}
                onSlowdownChange={setSlowdown}
                useDelays={wavesUseDelays}
                onUseDelaysChange={(on) => {
                  setWavesUseDelays(on)
                  setWavesRestart((n) => n + 1)
                }}
                showFlash={showFlash}
                listener={activeListener}
                arrivals={listenerArrivals}
              />
            )}
            {showListeningTest && <ListeningTest suggestion={suggestion} />}
          </div>

          <aside className="results sidebar">
            {rowGroups.length > 0 && (
              <PeopleByRowPanel
                groups={rowGroups}
                selectedPersonId={selection?.kind === 'listener' ? selection.id : null}
                onSelectPerson={(id) => select({ kind: 'listener', id })}
              />
            )}
            {waves && report && (
              <WavesReport
                report={report}
                clock={waves}
                onSelectPerson={(id) => select({ kind: 'listener', id })}
              />
            )}
            <ResultsPanel listener={activeListener} levels={levels} />
            <DelayPanel
              listener={activeListener}
              delays={delays}
              temperatureC={temperatureC}
              offsetMs={offsetMs}
              onOffsetChange={(o) => change('offset', (p) => ({ ...p, offsetMs: o }))}
              onAlign={alignSpeaker}
              onSetAll={setDelaysForListener}
            />
            <PowerPanel
              rows={powerRows}
              targetDb={targetDb}
              headroomDb={headroomDb}
              hasListeners={listeners.length > 0}
              onTargetChange={(t) => change('target', (p) => ({ ...p, targetDb: t }))}
              onHeadroomChange={(h) => change('headroom', (p) => ({ ...p, headroomDb: h }))}
              onSetPower={(id, powerW) => updateSpeaker(id, { powerW }, `power:${id}`)}
            />
          </aside>
        </div>
      </div>
      <WorkedSheet
        room={room}
        speakers={speakers}
        listeners={listeners}
        objects={objects}
        seatBlocks={seats}
        models={models}
        temperatureC={temperatureC}
        offsetMs={offsetMs}
        targetDb={targetDb}
        headroomDb={headroomDb}
      />
    </>
  )
}

export default App
