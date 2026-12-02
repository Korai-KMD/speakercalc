/**
 * Geometry helpers. Positions are in metres, measured from the room's
 * bottom-left corner when viewed from above.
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

/** A rectangular room, in metres. x runs across the width, y along the length. */
export interface Room {
  widthM: number
  lengthM: number
}

/** The nearest point inside the room (walls included), in metres. */
export function clampToRoom(p: Point, room: Room): Point {
  return {
    x: Math.min(Math.max(p.x, 0), room.widthM),
    y: Math.min(Math.max(p.y, 0), room.lengthM),
  }
}

/** Straight-line distance between two points, in metres. */
export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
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
