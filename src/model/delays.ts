/**
 * Delay times for every delay speaker, measured to one listener. Pure
 * functions only; the formula itself lives in src/acoustics.
 */
import { distance } from '../acoustics/geometry'
import { delayTime, speedOfSound } from '../acoustics/acoustics'
import type { Listener } from './listeners'
import type { PlacedSpeaker } from './speakers'

export interface DelayRow {
  speaker: PlacedSpeaker
  /** Distance from this delay speaker to the listener, in metres. */
  delayDistanceM: number
  /** Time the stage sound takes to cover the extra distance, in ms (before the offset). */
  travelMs: number
  /** The delay to set on this speaker, in ms. Never below 0. */
  delayMs: number
  /** True when this delay speaker is further from the listener than the main speaker. */
  behindMain: boolean
}

export interface ListenerDelays {
  /** The main speaker nearest the listener: its sound arrives first. */
  main: PlacedSpeaker | null
  mainDistanceM: number | null
  speedMps: number
  rows: DelayRow[]
  problem?: string
}

/** The delay time for every delay speaker, measured to one listener. */
export function delaysAtListener(
  listener: Listener,
  speakers: readonly PlacedSpeaker[],
  temperatureC: number,
  offsetMs: number,
): ListenerDelays {
  const speedMps = speedOfSound(temperatureC)
  const mains = speakers.filter((s) => s.role === 'main')
  const delays = speakers.filter((s) => s.role === 'delay')

  if (mains.length === 0) {
    return {
      main: null,
      mainDistanceM: null,
      speedMps,
      rows: [],
      problem: 'Add a main speaker. Delay times are measured from the main speakers.',
    }
  }

  let main = mains[0]
  let mainDistanceM = distance(listener, main)
  for (const s of mains.slice(1)) {
    const d = distance(listener, s)
    if (d < mainDistanceM) {
      main = s
      mainDistanceM = d
    }
  }

  const rows = delays.map((speaker): DelayRow => {
    const delayDistanceM = distance(listener, speaker)
    return {
      speaker,
      delayDistanceM,
      travelMs: delayTime(mainDistanceM, delayDistanceM, temperatureC, 0),
      delayMs: delayTime(mainDistanceM, delayDistanceM, temperatureC, offsetMs),
      behindMain: delayDistanceM > mainDistanceM,
    }
  })

  return {
    main,
    mainDistanceM,
    speedMps,
    rows,
    problem: rows.length === 0 ? 'There are no delay speakers yet.' : undefined,
  }
}
