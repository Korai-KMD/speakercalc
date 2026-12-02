/**
 * Geometry helpers. Positions are in metres, measured from the room's
 * bottom-left corner when viewed from above. Heights (z) are metres above
 * the floor.
 *
 * This file is the pattern for everything else in src/acoustics:
 * small pure functions, units in the doc comment, and a test file beside it.
 */

export interface Point {
  /** Metres across the room. */
  x: number
  /** Metres along the room. */
  y: number
}

/** A point in the room with a height. */
export interface Point3 extends Point {
  /** Metres above the floor. */
  z: number
}

/** A box-shaped room, in metres. x runs across the width, y along the length, z up to the ceiling. */
export interface Room {
  widthM: number
  lengthM: number
  /** Floor to ceiling. */
  heightM: number
}

/** The nearest point inside the room (walls included), in metres. */
export function clampToRoom(p: Point, room: Room): Point {
  return {
    x: Math.min(Math.max(p.x, 0), room.widthM),
    y: Math.min(Math.max(p.y, 0), room.lengthM),
  }
}

/** A height kept between the floor (0) and the ceiling, in metres. */
export function clampHeight(z: number, room: Room): number {
  return Math.min(Math.max(z, 0), room.heightM)
}

/** Distance between two points seen from above (along the floor, ignoring height), in metres. */
export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

/**
 * Straight-line distance through the air between two points with heights,
 * in metres: √(dx² + dy² + dz²). This is the distance sound travels.
 */
export function distance3d(a: Point3, b: Point3): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
}

/**
 * The point on the straight line from a to b that is nearest to p. `maxT`
 * (0 to 1) stops it short of b: 1 allows b itself, 0.9 stops 10% before it.
 */
export function closestPointOnSegment(p: Point, a: Point, b: Point, maxT = 1): Point {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSq = dx * dx + dy * dy
  if (lengthSq === 0) return { x: a.x, y: a.y }
  const t = Math.min(Math.max(((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq, 0), maxT)
  return { x: a.x + t * dx, y: a.y + t * dy }
}
