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
 * The delay and level difference a listener in the room actually gets from
 * the first usable delay speaker and the nearest main speaker, so the test
 * can play what that seat would hear. Null if the room has no such pair.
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
  return {
    delayMs: clamp(row.delayMs, 0, DEMO_MAX_DELAY_MS),
    levelDiffDb: clamp(delayDb - mainDb, DEMO_MIN_LEVEL_DB, DEMO_MAX_LEVEL_DB),
    description: `${row.speaker.label} against ${delays.main.label}, heard at ${listenerLabel}`,
  }
}
