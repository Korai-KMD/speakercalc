/**
 * Foldback monitors: what the performer standing in front of each wedge
 * hears. Pure functions only; the level comes from splAtDistance in
 * src/acoustics. Foldback is not counted in any audience level.
 */
import { splAtDistance } from '../acoustics/acoustics'
import type { SpeakerModel } from './library'
import type { PlacedSpeaker } from './speakers'

export interface PerformerLevel {
  speaker: PlacedSpeaker
  model: SpeakerModel | undefined
  distanceM: number
  /** Level at the performer, in dB, or null if it can't be worked out. */
  splDb: number | null
  problem?: string
}

/** The level a performer hears from their foldback wedge, at the wedge's performer distance. */
export function performerLevel(speaker: PlacedSpeaker, models: readonly SpeakerModel[]): PerformerLevel {
  const model = models.find((m) => m.id === speaker.modelId)
  const distanceM = speaker.performerDistanceM
  if (!model) return { speaker, model, distanceM, splDb: null, problem: 'Its speaker model is missing.' }
  try {
    return { speaker, model, distanceM, splDb: splAtDistance(model.sensitivityDb, speaker.powerW, distanceM) }
  } catch (e) {
    if (!(e instanceof RangeError)) throw e
    const problem =
      distanceM <= 0 ? 'The performer distance must be more than 0 m.' : 'Its power must be more than 0 W.'
    return { speaker, model, distanceM, splDb: null, problem }
  }
}

/** Every foldback wedge that is switched on, with what its performer hears. */
export function foldbackLevels(
  speakers: readonly PlacedSpeaker[],
  models: readonly SpeakerModel[],
): PerformerLevel[] {
  return speakers.filter((s) => s.role === 'foldback' && !s.muted).map((s) => performerLevel(s, models))
}
