/**
 * Settings for the headphone listening test. Pure functions only.
 */
import type { ListenerDelays } from './delays'
import type { ListenerLevels } from './listeners'

export const DEMO_MAX_DELAY_MS = 80
export const DEMO_MIN_LEVEL_DB = -20
export const DEMO_MAX_LEVEL_DB = 10

export interface DemoSettings {
  /** Delay applied to the delay speaker (right ear), in ms. */
  delayMs: number
  /** Level of the delay speaker compared with the main speaker, in dB. */
  levelDiffDb: number
}

export interface RoomSuggestion extends DemoSettings {
  /** Where these numbers come from, e.g. "S3 against S1, heard at L1". */
  description: string
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)

/**
 * What a listener in the room actually hears from the first delay speaker in
 * front of them and the nearest main speaker: how long after the stage sound
 * the delay speaker's sound arrives (with the delay set on it), and how much
 * louder or quieter it is. The test can then play that seat. Null if the room
 * has no such pair.
 */
export function suggestionFromRoom(
  levels: ListenerLevels | null,
  delays: ListenerDelays | null,
  listenerLabel: string,
): RoomSuggestion | null {
  if (!levels || !delays?.main) return null
  const row = delays.rows.find((r) => !r.behindMain)
  if (!row) return null
  const mainDb = levels.rows.find((r) => r.speaker.id === delays.main?.id)?.splDb
  const delayDb = levels.rows.find((r) => r.speaker.id === row.speaker.id)?.splDb
  if (mainDb == null || delayDb == null) return null
  const early = row.gapMs < 0 ? ' (it arrives first, which this test can only play as 0 ms)' : ''
  return {
    delayMs: clamp(row.gapMs, 0, DEMO_MAX_DELAY_MS),
    levelDiffDb: clamp(delayDb - mainDb, DEMO_MIN_LEVEL_DB, DEMO_MAX_LEVEL_DB),
    description: `${row.speaker.label} against ${delays.main.label}, heard at ${listenerLabel}, with ${row.speaker.label} set to ${row.settingMs.toFixed(1)} ms${early}`,
  }
}
