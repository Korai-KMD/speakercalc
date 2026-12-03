/**
 * Objects in the room: a stage, a bar, a mixing desk. They are drawn only;
 * they do not block or absorb sound (CLAUDE.md). Pure functions only.
 */
import type { Room } from '../acoustics/geometry'

export interface RoomObject {
  id: string
  label: string
  /** Centre, metres across the room. */
  x: number
  /** Centre, metres along the room. */
  y: number
  /** Size across the room, in metres. */
  widthM: number
  /** Size along the room, in metres. */
  lengthM: number
  /** How tall it is, in metres. Only used for drawing the 3D view. */
  heightM: number
}

/** New objects start 1 m tall (a typical stage or bar). */
export const DEFAULT_OBJECT_HEIGHT_M = 1

/** Suggested names in the label box. */
export const OBJECT_SUGGESTIONS = ['Stage', 'Bar', 'Mixing desk', 'Seating', 'Dance floor', 'Door']

export const MIN_OBJECT_M = 0.5

/**
 * "Stage" for the first stage, then "Object 2", "Object 3", ... Always past the
 * highest "Object N" in use, so two objects never get the same name.
 */
export function nextObjectLabel(objects: readonly RoomObject[]): string {
  if (!objects.some((o) => o.label === 'Stage')) return 'Stage'
  const highest = objects.reduce((max, o) => {
    const n = /^Object (\d+)$/.exec(o.label)
    return n ? Math.max(max, Number(n[1])) : max
  }, 0)
  return `Object ${Math.max(objects.length, highest) + 1}`
}

/**
 * The object resized to fit in the room if it is too big (or too tall for
 * the ceiling), then moved so the whole rectangle is inside the walls.
 */
export function keepObjectInside(obj: RoomObject, room: Room): RoomObject {
  const widthM = Math.min(obj.widthM, room.widthM)
  const lengthM = Math.min(obj.lengthM, room.lengthM)
  const heightM = Math.min(obj.heightM, room.heightM)
  const x = Math.min(Math.max(obj.x, widthM / 2), room.widthM - widthM / 2)
  const y = Math.min(Math.max(obj.y, lengthM / 2), room.lengthM - lengthM / 2)
  if (
    x === obj.x &&
    y === obj.y &&
    widthM === obj.widthM &&
    lengthM === obj.lengthM &&
    heightM === obj.heightM
  ) {
    return obj
  }
  return { ...obj, x, y, widthM, lengthM, heightM }
}

/**
 * A new object. The first is a stage against the bottom wall (y = 0), 8 m
 * by 4 m; later ones are 3 m squares in the middle of the room.
 */
export function createObject(objects: readonly RoomObject[], room: Room, id: string): RoomObject {
  const label = nextObjectLabel(objects)
  const isStage = label === 'Stage'
  const widthM = isStage ? 8 : 3
  const lengthM = isStage ? 4 : 3
  const draft = {
    id,
    label,
    widthM,
    lengthM,
    heightM: DEFAULT_OBJECT_HEIGHT_M,
    x: room.widthM / 2,
    y: isStage ? lengthM / 2 : room.lengthM / 2,
  }
  return keepObjectInside(draft, room)
}
