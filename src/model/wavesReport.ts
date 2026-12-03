/**
 * The sound-waves report: a summary of what everyone hears, shown beside the
 * room while the sound waves play. It only gathers results from the existing
 * helpers (levels, delay checks, arrivals); it adds no new formula.
 * Pure functions only.
 */
import { delaysAtListener, type ListenerDelays, type TimingStatus } from './delays'
import type { SpeakerModel } from './library'
import { levelsAtListener, type Listener } from './listeners'
import type { PlacedSpeaker } from './speakers'
import { arrivals, type Arrival } from './waves'

export interface PersonReport {
  listener: Listener
  /** Combined level they hear, in dB, or null if it can't be worked out. */
  levelDb: number | null
  /** The first clap to reach them (which speaker, and when). Null with no speakers. */
  first: Arrival | null
  /** Their worst delay-speaker timing; 'ok' with no delay speakers; null with no main speaker. */
  timing: TimingStatus | null
}

export interface WavesReport {
  people: PersonReport[]
  /** Loudest and quietest person (the first one on a tie), or null when no level is known. */
  loudest: PersonReport | null
  quietest: PersonReport | null
  /** People by timing result. */
  byTiming: Record<TimingStatus, Listener[]>
}

/**
 * One person's timing from their delay checks: 'early' if any delay speaker
 * arrives before the stage, else 'echo' if any arrives over the precedence
 * window, else 'ok'. Null when there is no main speaker to measure from.
 */
export function worstTiming(delays: ListenerDelays): TimingStatus | null {
  if (!delays.main) return null
  if (delays.rows.some((r) => r.timing === 'early')) return 'early'
  if (delays.rows.some((r) => r.timing === 'echo')) return 'echo'
  return 'ok'
}

/** The report for everyone, from the audience speakers (no muted or foldback). */
export function wavesReport(
  listeners: readonly Listener[],
  speakers: readonly PlacedSpeaker[],
  models: readonly SpeakerModel[],
  emit: ReadonlyMap<string, number>,
  speedMps: number,
  temperatureC: number,
  offsetMs: number,
): WavesReport {
  const people = listeners.map(
    (listener): PersonReport => ({
      listener,
      levelDb: levelsAtListener(listener, speakers, models).totalDb,
      first: arrivals(listener, speakers, models, emit, speedMps)[0] ?? null,
      timing: worstTiming(delaysAtListener(listener, speakers, temperatureC, offsetMs)),
    }),
  )
  let loudest: PersonReport | null = null
  let quietest: PersonReport | null = null
  for (const p of people) {
    if (p.levelDb === null) continue
    if (!loudest || p.levelDb > (loudest.levelDb as number)) loudest = p
    if (!quietest || p.levelDb < (quietest.levelDb as number)) quietest = p
  }
  const byTiming: Record<TimingStatus, Listener[]> = { ok: [], early: [], echo: [] }
  for (const p of people) if (p.timing) byTiming[p.timing].push(p.listener)
  return { people, loudest, quietest, byTiming }
}

/** How many people the first clap has reached by time tMs (ms after the signal starts). */
export function reachedBy(report: WavesReport, tMs: number): number {
  return report.people.filter((p) => p.first !== null && p.first.arrivalMs <= tMs).length
}
