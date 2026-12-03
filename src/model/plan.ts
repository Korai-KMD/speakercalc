/** The whole plan: the room and everything in it. Undo, redo and saving all work on this. */
import type { Room } from '../acoustics/geometry'
import type { Listener } from './listeners'
import type { RoomObject } from './objects'
import type { SeatBlock } from './seats'
import type { PlacedSpeaker } from './speakers'

/** Room size limits, in metres (the Room boxes and a saved plan both keep to these). */
export const MIN_ROOM_M = 1
export const MAX_ROOM_M = 200
export const MIN_CEILING_M = 2
export const MAX_CEILING_M = 50

export interface Plan {
  room: Room
  temperatureC: number
  offsetMs: number
  /** Level to reach at every listener, in dB. */
  targetDb: number
  headroomDb: number
  /** Height the level map is worked out at, in metres above the floor. */
  mapEarHeightM: number
  speakers: PlacedSpeaker[]
  listeners: Listener[]
  objects: RoomObject[]
  /** Blocks of chairs. */
  seats: SeatBlock[]
}

/** The plan with everything placed in the room removed; the room and its settings stay. */
export function clearPlaced(plan: Plan): Plan {
  return { ...plan, speakers: [], listeners: [], objects: [], seats: [] }
}

/** How many things are placed in the room. */
export function placedCount(plan: Plan): number {
  return plan.speakers.length + plan.listeners.length + plan.objects.length + plan.seats.length
}
