/**
 * Listeners: the people in the room, where we want to know the level. On
 * screen they are called people (P1, P2, ...). Pure functions only.
 * Positions are in metres from the bottom-left corner.
 */
import { clampHeight, clampToRoom, distance3d, type Room } from '../acoustics/geometry'
import { combineLevels, splAtDistance } from '../acoustics/acoustics'
import type { SpeakerModel } from './library'
import type { PlacedSpeaker } from './speakers'

export interface Listener {
  id: string
  label: string
  /** Metres across the room. */
  x: number
  /** Metres along the room. */
  y: number
  /** Ear height, metres above the floor. */
  z: number
}

/** A seated person's ears are about 1.2 m above the floor … */
export const DEFAULT_EAR_HEIGHT_M = 1.2
/** … and a standing person's about 1.7 m. */
export const STANDING_EAR_HEIGHT_M = 1.7

/** The next free label: P1, P2, ... (P for person). */
export function nextListenerLabel(listeners: readonly Listener[]): string {
  const highest = listeners.reduce((max, l) => {
    const n = /^P(\d+)$/.exec(l.label)
    return n ? Math.max(max, Number(n[1])) : max
  }, 0)
  return `P${highest + 1}`
}

/** A new listener three-quarters of the way to the back wall, nudged so they don't stack. */
export function createListener(listeners: readonly Listener[], room: Room, id: string): Listener {
  const nudgeM = listeners.length % 5
  const position = clampToRoom({ x: room.widthM / 2 + nudgeM, y: room.lengthM * 0.25 }, room)
  return { id, label: nextListenerLabel(listeners), ...position, z: clampHeight(DEFAULT_EAR_HEIGHT_M, room) }
}

/** What one speaker gives one listener. splDb is null when it can't be worked out. */
export interface SpeakerLevel {
  speaker: PlacedSpeaker
  model: SpeakerModel | undefined
  distanceM: number
  splDb: number | null
  problem?: string
}

export interface ListenerLevels {
  rows: SpeakerLevel[]
  /** Combined level from every speaker, or null if any row has a problem. */
  totalDb: number | null
  problem?: string
}

/** The level from each speaker at a listener, and the combined total. */
export function levelsAtListener(
  listener: Listener,
  speakers: readonly PlacedSpeaker[],
  models: readonly SpeakerModel[],
): ListenerLevels {
  const rows = speakers.map((speaker): SpeakerLevel => {
    const model = models.find((m) => m.id === speaker.modelId)
    const distanceM = distance3d(listener, speaker)
    if (!model) {
      return { speaker, model, distanceM, splDb: null, problem: 'Its speaker model is missing.' }
    }
    try {
      return { speaker, model, distanceM, splDb: splAtDistance(model.sensitivityDb, speaker.powerW, distanceM) }
    } catch (e) {
      if (!(e instanceof RangeError)) throw e
      const problem =
        distanceM <= 0
          ? 'The listener is standing on the speaker (0 m). Move one of them.'
          : 'Its power must be more than 0 W.'
      return { speaker, model, distanceM, splDb: null, problem }
    }
  })

  if (rows.length === 0) {
    return { rows, totalDb: null, problem: 'There are no speakers in the room yet.' }
  }
  const bad = rows.find((r) => r.splDb === null)
  if (bad) {
    return { rows, totalDb: null, problem: `${bad.speaker.label}: ${bad.problem}` }
  }
  return { rows, totalDb: combineLevels(rows.map((r) => r.splDb as number)) }
}
