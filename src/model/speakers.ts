/**
 * Placed speakers: the speakers standing in the room. Pure functions only,
 * so they can be tested without a screen. Positions are in metres from the
 * room's bottom-left corner.
 */
import { clampToRoom, type Point, type Room } from '../acoustics/geometry'
import type { SpeakerModel } from './library'

export type SpeakerRole = 'main' | 'delay'

export interface PlacedSpeaker {
  id: string
  label: string
  role: SpeakerRole
  /** The library model this speaker uses. */
  modelId: string
  /** Amplifier power in watts. More than 0, at most the model's continuous power. */
  powerW: number
  /**
   * The delay set on this speaker's signal, in ms, like the delay knob on a
   * processor. Only delay speakers use it; it starts at 0 until set or aligned.
   */
  delayMs: number
  /**
   * The main speaker this delay speaker is linked to, or null. A linked
   * speaker's delay is kept in time with that main automatically.
   */
  linkedMainId: string | null
  /**
   * True when the speaker is switched off. It stays in the room with its
   * settings, but no calculation counts it until it is unmuted.
   */
  muted: boolean
  /** Metres across the room. */
  x: number
  /** Metres along the room. */
  y: number
}

/** The next free label: S1, S2, ... (one more than the highest in use). */
export function nextLabel(speakers: readonly PlacedSpeaker[]): string {
  const highest = speakers.reduce((max, s) => {
    const n = /^S(\d+)$/.exec(s.label)
    return n ? Math.max(max, Number(n[1])) : max
  }, 0)
  return `S${highest + 1}`
}

/**
 * A new speaker near the middle of the room, driven at the model's full
 * continuous power. Each new one is nudged 1 m across from the last so they
 * do not stack on top of each other.
 */
export function createSpeaker(
  speakers: readonly PlacedSpeaker[],
  role: SpeakerRole,
  model: SpeakerModel,
  room: Room,
  id: string,
): PlacedSpeaker {
  const nudgeM = speakers.length % 5
  const position = clampToRoom({ x: room.widthM / 2 + nudgeM, y: room.lengthM / 2 }, room)
  return {
    id,
    label: nextLabel(speakers),
    role,
    modelId: model.id,
    powerW: model.powerContinuousW,
    delayMs: 0,
    linkedMainId: null,
    muted: false,
    ...position,
  }
}

/** The speakers that are making sound (not muted). Every calculation uses these. */
export function audibleSpeakers(speakers: readonly PlacedSpeaker[]): PlacedSpeaker[] {
  return speakers.filter((s) => !s.muted)
}

/** Switch a speaker to another model. Power is lowered if the new model can't take it. */
export function changeModel(speaker: PlacedSpeaker, model: SpeakerModel): PlacedSpeaker {
  return {
    ...speaker,
    modelId: model.id,
    powerW: Math.min(speaker.powerW, model.powerContinuousW),
  }
}

/**
 * Every item (speaker or listener) moved inside the room, e.g. after the
 * room is made smaller. Items already inside are returned unchanged.
 */
export function keepInsideRoom<T extends Point>(items: readonly T[], room: Room): T[] {
  return items.map((s) => {
    const p = clampToRoom(s, room)
    return p.x === s.x && p.y === s.y ? s : { ...s, ...p }
  })
}
