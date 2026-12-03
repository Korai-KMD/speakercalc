/**
 * The floor grid and grid lock (L key): with grid lock on, dragged and
 * nudged items land on the nearest grid point. Pure functions only.
 */
import type { Point, Room } from '../acoustics/geometry'

/** Grid spacing in metres: 1 m, 2 m in rooms longer than 30 m, 5 m in rooms longer than 60 m. */
export function gridStepM(room: Room): number {
  const longest = Math.max(room.widthM, room.lengthM)
  return longest > 60 ? 5 : longest > 30 ? 2 : 1
}

/** One coordinate on the nearest grid line between 0 and the wall (never past it). */
function snapOne(value: number, stepM: number, wallM: number): number {
  const lastLine = Math.floor(wallM / stepM) * stepM
  return Math.min(Math.max(Math.round(value / stepM) * stepM, 0), lastLine)
}

/** The nearest grid point (where two grid lines cross) inside the room. */
export function snapToGrid(p: Point, stepM: number, room: Room): Point {
  return { x: snapOne(p.x, stepM, room.widthM), y: snapOne(p.y, stepM, room.lengthM) }
}
