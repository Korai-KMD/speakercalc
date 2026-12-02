/**
 * Placed speakers: the speakers standing in the room. Pure functions only,
 * so they can be tested without a screen. Positions are in metres from the
 * room's bottom-left corner.
 */
import { clampToRoom, type Room } from '../acoustics/geometry'

export type SpeakerRole = 'main' | 'delay'

export interface PlacedSpeaker {
  id: string
  label: string
  role: SpeakerRole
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
 * A new speaker near the middle of the room. Each new one is nudged 1 m
 * across from the last so they do not stack on top of each other.
 */
export function createSpeaker(
  speakers: readonly PlacedSpeaker[],
  role: SpeakerRole,
  room: Room,
  id: string,
): PlacedSpeaker {
  const nudgeM = speakers.length % 5
  const position = clampToRoom({ x: room.widthM / 2 + nudgeM, y: room.lengthM / 2 }, room)
  return { id, label: nextLabel(speakers), role, ...position }
}

/** Every speaker moved inside the room, e.g. after the room is made smaller. */
export function keepInsideRoom(speakers: readonly PlacedSpeaker[], room: Room): PlacedSpeaker[] {
  return speakers.map((s) => {
    const p = clampToRoom(s, room)
    return p.x === s.x && p.y === s.y ? s : { ...s, ...p }
  })
}
