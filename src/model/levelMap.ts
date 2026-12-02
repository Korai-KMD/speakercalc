/**
 * The level map: the combined level at the centre of every square of a grid
 * laid over the room. Pure functions only; the maths is in src/acoustics.
 */
import type { Room } from '../acoustics/geometry'
import type { SpeakerModel } from './library'
import { levelsAtListener } from './listeners'
import type { PlacedSpeaker } from './speakers'

export interface LevelMap {
  /** Size of each grid square, in metres. */
  cellM: number
  cols: number
  rows: number
  /** Level in dB at each cell centre, row by row from y = 0; null where it can't be worked out. */
  levels: (number | null)[]
}

/** About this many squares along the longer wall: fine enough to see, quick to draw live. */
export const CELLS_ALONG_LONGEST_WALL = 60
const MIN_CELL_M = 0.25

/** Grid square size for a room: about 60 squares along the longer wall, never under 0.25 m. */
export function cellSizeFor(room: Room): number {
  return Math.max(MIN_CELL_M, Math.max(room.widthM, room.lengthM) / CELLS_ALONG_LONGEST_WALL)
}

/** The combined level at the centre of every grid square, at ear height (metres above the floor). */
export function buildLevelMap(
  room: Room,
  speakers: readonly PlacedSpeaker[],
  models: readonly SpeakerModel[],
  earHeightM: number,
  cellM: number = cellSizeFor(room),
): LevelMap {
  const cols = Math.ceil(room.widthM / cellM)
  const rows = Math.ceil(room.lengthM / cellM)
  const levels: (number | null)[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const point = {
        id: '',
        label: '',
        x: Math.min((c + 0.5) * cellM, room.widthM),
        y: Math.min((r + 0.5) * cellM, room.lengthM),
        z: earHeightM,
      }
      levels.push(levelsAtListener(point, speakers, models).totalDb)
    }
  }
  return { cellM, cols, rows, levels }
}

/** The level in the grid square that contains a point, or null. */
export function levelAt(map: LevelMap, x: number, y: number): number | null {
  const c = Math.min(Math.floor(x / map.cellM), map.cols - 1)
  const r = Math.min(Math.floor(y / map.cellM), map.rows - 1)
  if (c < 0 || r < 0) return null
  return map.levels[r * map.cols + c] ?? null
}

/**
 * The colour bands, quietest first: 5 dB each from 85 to 100 dB, with
 * everything quieter or louder in the end bands. Fixed (not scaled to the
 * room), so the same colour always means the same level. Five bands is the
 * most one blue can show while each step stays easy to tell apart (checked
 * with the dataviz palette validator). Colours are CSS variables
 * --band-0 to --band-4 in index.css, with separate light and dark steps.
 */
export const LEVEL_BANDS = [
  { label: 'under 85', fromDb: -Infinity },
  { label: '85–90', fromDb: 85 },
  { label: '90–95', fromDb: 90 },
  { label: '95–100', fromDb: 95 },
  { label: '100 and over', fromDb: 100 },
] as const

/** Index into LEVEL_BANDS for a level in dB. */
export function bandIndex(levelDb: number): number {
  let index = 0
  LEVEL_BANDS.forEach((band, i) => {
    if (levelDb >= band.fromDb) index = i
  })
  return index
}
