/**
 * Linking a delay speaker to a main speaker. A linked delay speaker is kept
 * in time with its main automatically: its delay is the time sound takes to
 * travel from the main to it, plus the precedence offset. For anyone standing
 * in line behind the delay speaker, that is exactly the delay formula in
 * CLAUDE.md, because dMain − dDelay is then the distance between the two
 * speakers. Pure functions only.
 */
import { delayTime } from '../acoustics/acoustics'
import { distance3d } from '../acoustics/geometry'
import type { PlacedSpeaker } from './speakers'

/** The main speaker a delay speaker is linked to, if the link is still valid. */
export function linkedMain(
  speaker: PlacedSpeaker,
  speakers: readonly PlacedSpeaker[],
): PlacedSpeaker | null {
  if (speaker.role !== 'delay' || !speaker.linkedMainId) return null
  return speakers.find((s) => s.id === speaker.linkedMainId && s.role === 'main') ?? null
}

/** The main speaker nearest to a speaker (the first one, on a tie), or null if there is none. */
export function nearestMainTo(
  speaker: PlacedSpeaker,
  speakers: readonly PlacedSpeaker[],
): PlacedSpeaker | null {
  let best: PlacedSpeaker | null = null
  let bestD = Infinity
  for (const s of speakers) {
    if (s.role !== 'main') continue
    const d = distance3d(s, speaker)
    if (d < bestD) {
      best = s
      bestD = d
    }
  }
  return best
}

export interface LinkInfo {
  main: PlacedSpeaker
  /** Distance between the two speakers, in metres. */
  distanceM: number
  /** The delay that keeps the delay speaker in time with the main, in ms. */
  delayMs: number
}

/** How a linked delay speaker is timed, or null if it is not linked. */
export function linkInfo(
  speaker: PlacedSpeaker,
  speakers: readonly PlacedSpeaker[],
  temperatureC: number,
  offsetMs: number,
): LinkInfo | null {
  const main = linkedMain(speaker, speakers)
  if (!main) return null
  const distanceM = distance3d(main, speaker)
  // As if the listener stood right at the delay speaker: dMain = distance, dDelay = 0.
  return { main, distanceM, delayMs: delayTime(distanceM, 0, temperatureC, offsetMs) }
}

/**
 * Bring every linked delay speaker's delay up to date, and drop links that
 * are no longer valid (the main was deleted, or is no longer a main speaker).
 * Returns the same list if nothing changed.
 */
export function syncLinkedDelays(
  speakers: readonly PlacedSpeaker[],
  temperatureC: number,
  offsetMs: number,
): PlacedSpeaker[] {
  let changed = false
  const next = speakers.map((s) => {
    if (s.linkedMainId === null) return s
    const info = linkInfo(s, speakers, temperatureC, offsetMs)
    if (!info) {
      changed = true
      return { ...s, linkedMainId: null }
    }
    if (info.delayMs === s.delayMs) return s
    changed = true
    return { ...s, delayMs: info.delayMs }
  })
  return changed ? next : (speakers as PlacedSpeaker[])
}
