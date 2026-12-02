/**
 * Maths for the 3D view. Pure functions only, so they can be tested without
 * a screen; the drawing itself is in src/components/Room3D.tsx.
 *
 * The 3D library (three.js) has y pointing up. The room has z up and y
 * along the length. So a room point (x, y, z) is drawn at (x, z, −y): the
 * stage wall (y = 0) is at the front and the back wall is further away.
 */
import type { Point3, Room } from '../acoustics/geometry'

export interface Vec3 {
  x: number
  y: number
  z: number
}

/** Where a room point (metres) is in the 3D scene. */
export function toWorld(p: Point3): Vec3 {
  return { x: p.x, y: p.z, z: -p.y }
}

/** The centre of the room's box, in the 3D scene. */
export function roomCentre(room: Room): Vec3 {
  return toWorld({ x: room.widthM / 2, y: room.lengthM / 2, z: room.heightM / 2 })
}

/** How far the starting camera is from the centre, as a multiple of the room's diagonal. */
const CAMERA_DISTANCE = 1.1
/** Starting camera: above the room, looking down at this angle (radians). */
const CAMERA_ELEVATION = 0.6
/** Starting camera: a little to the side of the back wall, so you see two walls (radians). */
const CAMERA_AZIMUTH = 0.5

/**
 * The starting view: from behind the back wall, up high and a little to the
 * side, looking at the middle of the room (as if from the back of the crowd
 * towards the stage). Far enough away that the whole room fits.
 */
export function defaultCamera(room: Room): { position: Vec3; target: Vec3 } {
  const target = roomCentre(room)
  const distance = CAMERA_DISTANCE * Math.hypot(room.widthM, room.lengthM, room.heightM)
  const flat = distance * Math.cos(CAMERA_ELEVATION)
  return {
    target,
    position: {
      x: target.x + flat * Math.sin(CAMERA_AZIMUTH),
      y: target.y + distance * Math.sin(CAMERA_ELEVATION),
      z: target.z - flat * Math.cos(CAMERA_AZIMUTH),
    },
  }
}

/**
 * How much to enlarge speakers and listeners so they stay visible in a big
 * room: real size up to a 30 m room, then in proportion.
 */
export function markerScale(room: Room): number {
  return Math.max(1, Math.max(room.widthM, room.lengthM) / 30)
}

/** Floor grid spacing: 1 m, or 5 m in rooms longer than 50 m so the lines don't crowd. */
export function gridStepFor(room: Room): number {
  return Math.max(room.widthM, room.lengthM) > 50 ? 5 : 1
}

/**
 * The six walls of the room as cut-off planes in the 3D scene. A point is
 * kept where normal · point + constant ≥ 0 for every plane, which is exactly
 * the inside of the room (as three.js clipping planes work). Used to cut
 * sound-wave bubbles off at the walls, floor and ceiling.
 */
export function roomClipPlanes(room: Room): { normal: Vec3; constant: number }[] {
  return [
    { normal: { x: 1, y: 0, z: 0 }, constant: 0 }, // left wall, x ≥ 0
    { normal: { x: -1, y: 0, z: 0 }, constant: room.widthM }, // right wall, x ≤ width
    { normal: { x: 0, y: 1, z: 0 }, constant: 0 }, // floor, height ≥ 0
    { normal: { x: 0, y: -1, z: 0 }, constant: room.heightM }, // ceiling, height ≤ ceiling
    { normal: { x: 0, y: 0, z: -1 }, constant: 0 }, // stage wall, room y ≥ 0
    { normal: { x: 0, y: 0, z: 1 }, constant: room.lengthM }, // back wall, room y ≤ length
  ]
}
