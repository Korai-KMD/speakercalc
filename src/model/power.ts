/**
 * Amplifier power check: how many watts each speaker needs to reach a target
 * level at the listeners it covers. Pure functions only; the formula is
 * amplifierPower in src/acoustics.
 *
 * Each listener is covered by their nearest speaker. A speaker needs enough
 * power to reach target + headroom at the furthest listener it covers, on its
 * own. Help from other speakers is ignored, so this errs on the safe side.
 */
import { amplifierPower, DEFAULT_HEADROOM_DB } from '../acoustics/acoustics'
import { distance3d } from '../acoustics/geometry'
import type { SpeakerModel } from './library'
import type { Listener } from './listeners'
import type { PlacedSpeaker } from './speakers'

export const DEFAULT_TARGET_DB = 95
export { DEFAULT_HEADROOM_DB }

export type PowerStatus =
  /** The speaker's power setting is already enough. */
  | 'ok'
  /** The model can do it, but the power setting is too low. */
  | 'raise'
  /** Even the model's full rated power is not enough. */
  | 'over-rating'
  /** No listener is nearest to this speaker. */
  | 'no-listeners'
  /** Can't be worked out (listener on the speaker, or model missing). */
  | 'problem'

export interface PowerRow {
  speaker: PlacedSpeaker
  model: SpeakerModel | undefined
  /** Listeners for whom this is the nearest speaker. */
  covers: Listener[]
  /** The furthest of those, and how far. */
  furthest: { listener: Listener; distanceM: number } | null
  /** Watts needed for target + headroom at the furthest covered listener. */
  neededW: number | null
  /** What to set the power to: needed, rounded up, but never above the rating. */
  suggestedW: number | null
  status: PowerStatus
  problem?: string
}

/** The nearest speaker to a point (the first one, on a tie), or null. */
function nearestSpeaker(p: Listener, speakers: readonly PlacedSpeaker[]): PlacedSpeaker | null {
  let best: PlacedSpeaker | null = null
  let bestD = Infinity
  for (const s of speakers) {
    const d = distance3d(p, s)
    if (d < bestD) {
      best = s
      bestD = d
    }
  }
  return best
}

export function powerNeeds(
  speakers: readonly PlacedSpeaker[],
  listeners: readonly Listener[],
  models: readonly SpeakerModel[],
  targetDb: number,
  headroomDb: number = DEFAULT_HEADROOM_DB,
): PowerRow[] {
  const covers = new Map<string, Listener[]>()
  for (const l of listeners) {
    const s = nearestSpeaker(l, speakers)
    if (s) covers.set(s.id, [...(covers.get(s.id) ?? []), l])
  }

  return speakers.map((speaker): PowerRow => {
    const model = models.find((m) => m.id === speaker.modelId)
    const mine = covers.get(speaker.id) ?? []
    const base = { speaker, model, covers: mine, neededW: null, suggestedW: null }

    if (mine.length === 0) return { ...base, furthest: null, status: 'no-listeners' }

    const furthest = mine
      .map((listener) => ({ listener, distanceM: distance3d(listener, speaker) }))
      .reduce((a, b) => (b.distanceM > a.distanceM ? b : a))

    if (!model) {
      return { ...base, furthest, status: 'problem', problem: 'Its speaker model is missing.' }
    }
    if (furthest.distanceM <= 0) {
      return {
        ...base,
        furthest,
        status: 'problem',
        problem: `${furthest.listener.label} is standing on it (0 m). Move one of them.`,
      }
    }

    const neededW = amplifierPower(targetDb, model.sensitivityDb, furthest.distanceM, headroomDb)
    const status: PowerStatus =
      neededW > model.powerContinuousW ? 'over-rating' : neededW > speaker.powerW ? 'raise' : 'ok'
    return {
      ...base,
      furthest,
      neededW,
      suggestedW: Math.min(Math.ceil(neededW), model.powerContinuousW),
      status,
    }
  })
}
