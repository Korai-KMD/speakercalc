/**
 * Aligning delay speakers to a listener. Pure functions only.
 *
 * In line: move the delay speaker (seen from above) onto the straight line
 * from the main speaker to the listener, so its sound comes from the same
 * direction as the stage sound. Its height stays the same. In time: set its delay so its sound arrives just after the
 * stage sound (the precedence offset).
 */
import { delayTime } from '../acoustics/acoustics'
import { closestPointOnSegment, distance, distance3d, type Point3 } from '../acoustics/geometry'
import type { ListenerDelays } from './delays'
import type { Listener } from './listeners'
import type { PlacedSpeaker } from './speakers'

/** An aligned delay speaker is never moved closer than this to the listener. */
export const MIN_ALIGN_DISTANCE_M = 1

/**
 * Where to move a delay speaker, and what delay to set, to line it up with
 * the main speaker for one listener. It moves the shortest way onto the line
 * from the main speaker to the listener, stopping at least 1 m short of the
 * listener.
 */
export function alignInLineAndTime(
  speaker: PlacedSpeaker,
  main: Point3,
  listener: Listener,
  temperatureC: number,
  offsetMs: number,
): { x: number; y: number; delayMs: number } {
  const floorM = distance(main, listener)
  const maxT = floorM > MIN_ALIGN_DISTANCE_M ? 1 - MIN_ALIGN_DISTANCE_M / floorM : 0
  const p = closestPointOnSegment(speaker, main, listener, maxT)
  // The delay uses the real distances through the air, heights included.
  const delayMs = delayTime(
    distance3d(main, listener),
    distance3d({ ...p, z: speaker.z }, listener),
    temperatureC,
    offsetMs,
  )
  return { x: p.x, y: p.y, delayMs }
}

/** Every delay speaker's delay set to what this listener needs, without moving anything. */
export function setAllDelays(
  speakers: readonly PlacedSpeaker[],
  delays: ListenerDelays,
): PlacedSpeaker[] {
  return speakers.map((s) => {
    const row = delays.rows.find((r) => r.speaker.id === s.id)
    return row ? { ...s, delayMs: row.delayMs } : s
  })
}
