/**
 * Sound waves: one "clap" from every speaker. The sound spreads as a growing
 * ball in every direction, filling the whole room; seen from above it is a
 * ring of the same radius. It grows at the speed of sound and gets weaker as
 * it spreads. Pure functions only; the
 * level comes from splAtDistance in src/acoustics.
 */
import { splAtDistance } from '../acoustics/acoustics'
import { distance3d, type Room } from '../acoustics/geometry'
import type { SpeakerModel } from './library'
import type { Listener } from './listeners'
import type { PlacedSpeaker } from './speakers'

/** Rings louder than this are drawn at full strength; quieter, fainter. */
export const STRONGEST_DB = 120
/** Rings at or below this are drawn at the faintest. */
export const WEAKEST_DB = 70

export interface Ring {
  speaker: PlacedSpeaker
  radiusM: number
  /** Level at the ring, in dB SPL. */
  levelDb: number
  /** 0 (faintest) to 1 (strongest), for drawing. */
  strength: number
}

export interface Arrival {
  speaker: PlacedSpeaker
  /** When the clap reaches the listener, in ms after the signal starts. */
  arrivalMs: number
  /** How loud it is when it gets there. Null if the listener is on the speaker. */
  levelDb: number | null
}

/**
 * When each speaker fires, in ms after the signal starts. Main speakers fire
 * at 0. Delay speakers fire after the delay set on them, or at 0 when delays
 * are switched off.
 */
export function emitTimes(
  speakers: readonly PlacedSpeaker[],
  useDelays: boolean,
): Map<string, number> {
  return new Map(
    speakers.map((s) => [s.id, useDelays && s.role === 'delay' ? s.delayMs : 0]),
  )
}

/** 0 to 1: how strong a level looks on screen. */
export function strengthOf(levelDb: number): number {
  return Math.min(1, Math.max(0, (levelDb - WEAKEST_DB) / (STRONGEST_DB - WEAKEST_DB)))
}

/** Every ring that exists at time tMs (ms after the signal starts). */
export function ringsAt(
  tMs: number,
  speakers: readonly PlacedSpeaker[],
  models: readonly SpeakerModel[],
  emit: ReadonlyMap<string, number>,
  speedMps: number,
): Ring[] {
  const rings: Ring[] = []
  for (const speaker of speakers) {
    const model = models.find((m) => m.id === speaker.modelId)
    const radiusM = (speedMps * (tMs - (emit.get(speaker.id) ?? 0))) / 1000
    if (!model || radiusM <= 0 || speaker.powerW <= 0) continue
    const levelDb = splAtDistance(model.sensitivityDb, speaker.powerW, radiusM)
    rings.push({ speaker, radiusM, levelDb, strength: strengthOf(levelDb) })
  }
  return rings
}

/** When, and how loud, each speaker's clap reaches a listener, earliest first. */
export function arrivals(
  listener: Listener,
  speakers: readonly PlacedSpeaker[],
  models: readonly SpeakerModel[],
  emit: ReadonlyMap<string, number>,
  speedMps: number,
): Arrival[] {
  return speakers
    .map((speaker) => {
      const model = models.find((m) => m.id === speaker.modelId)
      const d = distance3d(listener, speaker)
      const levelDb = model && d > 0 ? splAtDistance(model.sensitivityDb, speaker.powerW, d) : null
      return { speaker, arrivalMs: (emit.get(speaker.id) ?? 0) + (d / speedMps) * 1000, levelDb }
    })
    .sort((a, b) => a.arrivalMs - b.arrivalMs)
}

/** How long a listener lights up when a clap reaches them, in ms of sound. */
export const FLASH_MS = 3

export interface Flash {
  listener: Listener
  /** The clap that is reaching them right now. */
  arrival: Arrival
}

/** Listeners a clap is reaching at time tMs (within FLASH_MS of it arriving), with that clap. */
export function flashingAt(
  tMs: number,
  listeners: readonly Listener[],
  speakers: readonly PlacedSpeaker[],
  models: readonly SpeakerModel[],
  emit: ReadonlyMap<string, number>,
  speedMps: number,
): Flash[] {
  const flashes: Flash[] = []
  for (const listener of listeners) {
    const arrival = arrivals(listener, speakers, models, emit, speedMps).find(
      (a) => tMs >= a.arrivalMs && tMs - a.arrivalMs < FLASH_MS,
    )
    if (arrival) flashes.push({ listener, arrival })
  }
  return flashes
}

/** How long one run of the animation lasts: until the last ring has crossed the room, corner to corner through the air. */
export function cycleLengthMs(
  room: Room,
  emit: ReadonlyMap<string, number>,
  speedMps: number,
): number {
  const latest = Math.max(0, ...emit.values())
  const diagonalM = Math.hypot(room.widthM, room.lengthM, room.heightM)
  return latest + (diagonalM / speedMps) * 1000
}
