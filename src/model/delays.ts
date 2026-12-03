/**
 * Delay times for every delay speaker, measured to one listener. Pure
 * functions only; the formula itself lives in src/acoustics.
 */
import { distance3d } from '../acoustics/geometry'
import { delayTime, speedOfSound, travelTimeMs } from '../acoustics/acoustics'
import { linkedMain } from './links'
import type { Listener } from './listeners'
import type { PlacedSpeaker } from './speakers'

/**
 * Sounds from two speakers less than this far apart (in ms) are heard as one
 * sound, placed where the first one came from (precedence effect). Further
 * apart, the second is heard as an echo. docs/acoustics.md: "about 30 ms".
 */
export const PRECEDENCE_WINDOW_MS = 30

/**
 * How the speaker's delay setting works out at this listener:
 * - 'early': it arrives before the stage sound, so the sound seems to come from it.
 * - 'ok': it arrives after the stage, inside the precedence window.
 * - 'echo': it arrives so late that it is heard as an echo.
 */
export type TimingStatus = 'early' | 'ok' | 'echo'

export interface DelayRow {
  speaker: PlacedSpeaker
  /** The main speaker this delay is measured from: the linked one, or else the nearest. */
  main: PlacedSpeaker
  /** Distance from that main speaker to the listener, in metres. */
  mainDistanceM: number
  /** True when the delay speaker is linked to its main (and kept in time automatically). */
  linked: boolean
  /** Distance from this delay speaker to the listener, in metres. */
  delayDistanceM: number
  /** Time the stage sound takes to cover the extra distance, in ms (before the offset). */
  travelMs: number
  /** The delay to set on this speaker, in ms. Never below 0. */
  delayMs: number
  /**
   * True when the delay works out below 0 ms: the delay speaker is so much further from the
   * listener than the main that even the offset can't make up for it, so 0 ms is used.
   */
  behindMain: boolean
  /** The delay currently set on the speaker, in ms. */
  settingMs: number
  /**
   * With that setting, how long after the stage sound this speaker's sound
   * arrives, in ms. Negative means it arrives first.
   */
  gapMs: number
  timing: TimingStatus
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
      problem: 'Add a main speaker (or unmute one). Delay times are measured from the main speakers.',
    }
  }

  let main = mains[0]
  let mainDistanceM = distance3d(listener, main)
  for (const s of mains.slice(1)) {
    const d = distance3d(listener, s)
    if (d < mainDistanceM) {
      main = s
      mainDistanceM = d
    }
  }

  const nearest = main
  const nearestDistanceM = mainDistanceM
  const rows = delays.map((speaker): DelayRow => {
    const link = linkedMain(speaker, speakers)
    const main = link ?? nearest
    const mainDistanceM = link ? distance3d(listener, link) : nearestDistanceM
    const delayDistanceM = distance3d(listener, speaker)
    const gapMs =
      speaker.delayMs +
      travelTimeMs(delayDistanceM, temperatureC) -
      travelTimeMs(mainDistanceM, temperatureC)
    return {
      speaker,
      main,
      mainDistanceM,
      linked: link !== null,
      delayDistanceM,
      // Not clamped: negative when the delay speaker is further away than the main.
      travelMs: travelTimeMs(mainDistanceM, temperatureC) - travelTimeMs(delayDistanceM, temperatureC),
      delayMs: delayTime(mainDistanceM, delayDistanceM, temperatureC, offsetMs),
      // CLAUDE.md: warn only when the result is below 0 ms (and 0 ms is used).
      behindMain:
        travelTimeMs(mainDistanceM, temperatureC) - travelTimeMs(delayDistanceM, temperatureC) + offsetMs < 0,
      settingMs: speaker.delayMs,
      gapMs,
      timing: gapMs < 0 ? 'early' : gapMs > PRECEDENCE_WINDOW_MS ? 'echo' : 'ok',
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
