/**
 * Copy and paste (Cmd/Ctrl+C, Cmd/Ctrl+V): a copy of a speaker, person,
 * object or seat block, moved a little so it doesn't sit on the original,
 * kept inside the room and given the next free name. Pure functions only.
 */
import { clampToRoom, type Room } from '../acoustics/geometry'
import { nextListenerLabel, type Listener } from './listeners'
import { keepObjectInside, type RoomObject } from './objects'
import { keepSeatsInside, nextSeatBlockLabel, type SeatBlock } from './seats'
import { nextLabel, type PlacedSpeaker } from './speakers'

/** A pasted copy lands this far right and this far up (on screen) from the original, in metres. */
export const PASTE_OFFSET_M = 0.5

/** What was copied: a snapshot of the item, so it can still be pasted after the original is deleted. */
export type Copied =
  | { kind: 'speaker'; item: PlacedSpeaker }
  | { kind: 'listener'; item: Listener }
  | { kind: 'object'; item: RoomObject }
  | { kind: 'seats'; item: SeatBlock }

/** The original's position moved by the paste offset, kept inside the walls. */
function shifted(p: { x: number; y: number }, room: Room) {
  return clampToRoom({ x: p.x + PASTE_OFFSET_M, y: p.y + PASTE_OFFSET_M }, room)
}

/**
 * A copy of a speaker with all its settings and the next free name for its
 * role (copying M1 when M2 exists gives M3). A copied delay speaker stays
 * linked to the same main, if that main is still in the room.
 */
export function copySpeaker(
  original: PlacedSpeaker,
  speakers: readonly PlacedSpeaker[],
  room: Room,
  id: string,
): PlacedSpeaker {
  const linkedMainId = speakers.some((s) => s.id === original.linkedMainId) ? original.linkedMainId : null
  return {
    ...original,
    id,
    label: nextLabel(speakers, original.role),
    linkedMainId,
    ...shifted(original, room),
  }
}

/** A copy of a person at the same ear height, with the next name (P5, ...). */
export function copyListener(original: Listener, listeners: readonly Listener[], room: Room, id: string): Listener {
  return { ...original, id, label: nextListenerLabel(listeners), ...shifted(original, room) }
}

/** A copy of an object, the same size, named "<name> copy". */
export function copyObject(original: RoomObject, room: Room, id: string): RoomObject {
  return keepObjectInside(
    {
      ...original,
      id,
      label: original.label ? `${original.label} copy` : '',
      x: original.x + PASTE_OFFSET_M,
      y: original.y + PASTE_OFFSET_M,
    },
    room,
  )
}

/** A copy of a seat block with the same rows and spacing, and the next name ("Seats 2"). */
export function copySeatBlock(original: SeatBlock, blocks: readonly SeatBlock[], room: Room, id: string): SeatBlock {
  return keepSeatsInside(
    {
      ...original,
      id,
      label: nextSeatBlockLabel(blocks),
      x: original.x + PASTE_OFFSET_M,
      y: original.y + PASTE_OFFSET_M,
    },
    room,
  )
}
