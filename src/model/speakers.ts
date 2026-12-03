/**
 * Placed speakers: the speakers standing in the room. Pure functions only,
 * so they can be tested without a screen. Positions are in metres from the
 * room's bottom-left corner.
 */
import { clampHeight, clampToRoom, type Point3, type Room } from '../acoustics/geometry'
import type { SpeakerModel } from './library'

/**
 * main: the stage speakers. delay: further out, timed to the mains.
 * foldback: a monitor wedge on the stage facing the performers. Foldback is
 * left out of every audience calculation (see audienceSpeakers).
 */
export type SpeakerRole = 'main' | 'delay' | 'foldback'

/** On a stand (or the floor), or hung from the ceiling. Only changes the drawing and starting height. */
export type SpeakerMount = 'stand' | 'hung'

/** Starting heights: main speakers flown high above the stage, delay speakers a bit lower. */
export const DEFAULT_MAIN_HEIGHT_M = 4
export const DEFAULT_DELAY_HEIGHT_M = 3
/** A foldback wedge sits on the stage floor. */
export const DEFAULT_FOLDBACK_HEIGHT_M = 0.3
/** A hung speaker starts this far below the ceiling. */
export const HUNG_BELOW_CEILING_M = 0.5
/** New foldback wedges start this far from the stage wall (y = 0), on the stage. */
export const FOLDBACK_START_Y_M = 3
/** How far a performer stands from their foldback wedge, to start with. */
export const DEFAULT_PERFORMER_DISTANCE_M = 1.5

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
  /** On a stand or hung from the ceiling. */
  mount: SpeakerMount
  /** Foldback only: how far the performer is from this wedge, in metres. */
  performerDistanceM: number
  /** Metres across the room. */
  x: number
  /** Metres along the room. */
  y: number
  /** Metres above the floor. */
  z: number
}

/** The first letter of each role's names: M1 (main), D1 (delay), F1 (foldback). */
export const ROLE_LETTER: Record<SpeakerRole, string> = { main: 'M', delay: 'D', foldback: 'F' }

/**
 * The next free name for a role: M1, M2, ... for mains, D1, ... for delays,
 * F1, ... for foldback. One more than the highest in use for that role, so
 * a name is never reused after a delete.
 */
export function nextLabel(speakers: readonly PlacedSpeaker[], role: SpeakerRole): string {
  const letter = ROLE_LETTER[role]
  const pattern = new RegExp(`^${letter}(\\d+)$`)
  const highest = speakers.reduce((max, s) => {
    const n = pattern.exec(s.label)
    return n ? Math.max(max, Number(n[1])) : max
  }, 0)
  return `${letter}${highest + 1}`
}

/** The speaker with a new role, and a new name to match (a main M2 that becomes a delay is D-something). */
export function changeRole(
  speaker: PlacedSpeaker,
  role: SpeakerRole,
  speakers: readonly PlacedSpeaker[],
): PlacedSpeaker {
  if (role === speaker.role) return speaker
  const others = speakers.filter((s) => s.id !== speaker.id)
  return { ...speaker, role, label: nextLabel(others, role) }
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
  mount: SpeakerMount = 'stand',
): PlacedSpeaker {
  const nudgeM = speakers.length % 5
  // Foldback wedges start on the stage, near the stage wall; everything else mid-room.
  const startY = role === 'foldback' ? FOLDBACK_START_Y_M : room.lengthM / 2
  const position = clampToRoom({ x: room.widthM / 2 + nudgeM, y: startY }, room)
  return {
    id,
    label: nextLabel(speakers, role),
    role,
    modelId: model.id,
    powerW: model.powerContinuousW,
    delayMs: 0,
    linkedMainId: null,
    muted: false,
    mount: role === 'foldback' ? 'stand' : mount,
    performerDistanceM: DEFAULT_PERFORMER_DISTANCE_M,
    ...position,
    z: startingHeight(role, role === 'foldback' ? 'stand' : mount, room),
  }
}

/** Where a new speaker starts: under the ceiling if hung, otherwise the usual height for its role. */
export function startingHeight(role: SpeakerRole, mount: SpeakerMount, room: Room): number {
  if (mount === 'hung') return clampHeight(room.heightM - HUNG_BELOW_CEILING_M, room)
  const byRole = { main: DEFAULT_MAIN_HEIGHT_M, delay: DEFAULT_DELAY_HEIGHT_M, foldback: DEFAULT_FOLDBACK_HEIGHT_M }
  return clampHeight(byRole[role], room)
}

/** The speakers that are making sound (not muted). */
export function audibleSpeakers(speakers: readonly PlacedSpeaker[]): PlacedSpeaker[] {
  return speakers.filter((s) => !s.muted)
}

/**
 * The speakers the audience hears: not muted, and not foldback. Foldback
 * wedges point at the performers, away from the audience; our model sends
 * sound equally in every direction, so counting them would wrongly make the
 * audience louder. Every audience calculation (levels, map, seats, power,
 * delays, waves, the sheet) uses these.
 */
export function audienceSpeakers(speakers: readonly PlacedSpeaker[]): PlacedSpeaker[] {
  return speakers.filter((s) => !s.muted && s.role !== 'foldback')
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
 * room is made smaller or the ceiling lower. Items already inside are
 * returned unchanged.
 */
export function keepInsideRoom<T extends Point3>(items: readonly T[], room: Room): T[] {
  return items.map((s) => {
    const p = clampToRoom(s, room)
    const z = clampHeight(s.z, room)
    return p.x === s.x && p.y === s.y && z === s.z ? s : { ...s, ...p, z }
  })
}
