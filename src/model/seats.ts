/**
 * Seats: blocks of chairs in straight rows, facing the stage (the y = 0
 * wall). Seats are drawn only; they don't block sound (CLAUDE.md). Each seat
 * has a level, worked out at seated ear height with the same formula as a
 * listener. Pure functions only.
 */
import type { Point, Room } from '../acoustics/geometry'
import type { SpeakerModel } from './library'
import { DEFAULT_EAR_HEIGHT_M, levelsAtListener } from './listeners'
import type { PlacedSpeaker } from './speakers'

export interface SeatBlock {
  id: string
  label: string
  /** Centre of the block, metres across the room. */
  x: number
  /** Centre of the block, metres along the room. */
  y: number
  rows: number
  seatsPerRow: number
  /** Centre to centre, across a row, in metres. */
  seatSpacingM: number
  /** Front of one row to the front of the next, in metres. */
  rowSpacingM: number
}

export interface Seat extends Point {
  id: string
  blockId: string
  /** "A" for the front row (nearest the stage), then "B", ... */
  row: string
  /** 1 for the left-most seat (smallest x). */
  number: number
  /** "Row A, seat 1". */
  label: string
}

export interface SeatLevel {
  seat: Seat
  /** Combined level at seated ear height, in dB, or null if it can't be worked out. */
  levelDb: number | null
}

/** Seated ear height used for every seat's level. */
export const SEAT_EAR_HEIGHT_M = DEFAULT_EAR_HEIGHT_M
export const DEFAULT_SEAT_SPACING_M = 0.5
export const DEFAULT_ROW_SPACING_M = 0.9
export const MAX_ROWS = 50
export const MAX_SEATS_PER_ROW = 100
/** A person dropped this close to a seat (in metres) sits in it. */
export const SNAP_TO_SEAT_M = 0.4

/** Row names: A to Z, then AA, AB, ... */
export function rowName(index: number): string {
  let name = ''
  let n = index
  do {
    name = String.fromCharCode(65 + (n % 26)) + name
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return name
}

/** The block's footprint on the floor, in metres. */
export function blockSize(block: SeatBlock): { widthM: number; lengthM: number } {
  return {
    widthM: block.seatsPerRow * block.seatSpacingM,
    lengthM: block.rows * block.rowSpacingM,
  }
}

/** Every seat in a block, front row first, left to right. */
export function seatsOf(block: SeatBlock): Seat[] {
  const { widthM, lengthM } = blockSize(block)
  const left = block.x - widthM / 2
  const front = block.y - lengthM / 2
  const seats: Seat[] = []
  for (let r = 0; r < block.rows; r++) {
    const row = rowName(r)
    for (let i = 0; i < block.seatsPerRow; i++) {
      seats.push({
        id: `${block.id}:${row}${i + 1}`,
        blockId: block.id,
        row,
        number: i + 1,
        label: `Row ${row}, seat ${i + 1}`,
        x: left + (i + 0.5) * block.seatSpacingM,
        y: front + (r + 0.5) * block.rowSpacingM,
      })
    }
  }
  return seats
}

/** The block moved (and if needed made smaller) so every seat is inside the room. */
export function keepSeatsInside(block: SeatBlock, room: Room): SeatBlock {
  const seatsPerRow = Math.max(1, Math.min(block.seatsPerRow, Math.floor(room.widthM / block.seatSpacingM)))
  const rows = Math.max(1, Math.min(block.rows, Math.floor(room.lengthM / block.rowSpacingM)))
  const { widthM, lengthM } = blockSize({ ...block, seatsPerRow, rows })
  const clampCentre = (c: number, size: number, wall: number) =>
    size >= wall ? wall / 2 : Math.min(Math.max(c, size / 2), wall - size / 2)
  const x = clampCentre(block.x, widthM, room.widthM)
  const y = clampCentre(block.y, lengthM, room.lengthM)
  if (x === block.x && y === block.y && rows === block.rows && seatsPerRow === block.seatsPerRow) {
    return block
  }
  return { ...block, x, y, rows, seatsPerRow }
}

/** A new block of 5 rows of 10 seats in the middle of the room, called "Seats 1", "Seats 2", ... */
export function createSeatBlock(blocks: readonly SeatBlock[], room: Room, id: string): SeatBlock {
  const highest = blocks.reduce((max, b) => {
    const n = /^Seats (\d+)$/.exec(b.label)
    return n ? Math.max(max, Number(n[1])) : max
  }, 0)
  return keepSeatsInside(
    {
      id,
      label: `Seats ${highest + 1}`,
      x: room.widthM / 2,
      y: room.lengthM / 2,
      rows: 5,
      seatsPerRow: 10,
      seatSpacingM: DEFAULT_SEAT_SPACING_M,
      rowSpacingM: DEFAULT_ROW_SPACING_M,
    },
    room,
  )
}

/** The level at every seat in a block, at seated ear height. */
export function seatLevels(
  block: SeatBlock,
  speakers: readonly PlacedSpeaker[],
  models: readonly SpeakerModel[],
): SeatLevel[] {
  return seatsOf(block).map((seat) => ({
    seat,
    levelDb: levelsAtListener(seatAsListener(seat), speakers, models).totalDb,
  }))
}

/** A seat as a listener sitting in it, for the level and worked-sheet helpers. */
export function seatAsListener(seat: Seat) {
  return { id: seat.id, label: seat.label, x: seat.x, y: seat.y, z: SEAT_EAR_HEIGHT_M }
}

/** The quietest and loudest seat (the first one on a tie), or null when no seat has a level. */
export function quietestAndLoudest(
  levels: readonly SeatLevel[],
): { quietest: SeatLevel; loudest: SeatLevel } | null {
  const known = levels.filter((l) => l.levelDb !== null)
  if (known.length === 0) return null
  let quietest = known[0]
  let loudest = known[0]
  for (const l of known) {
    if ((l.levelDb as number) < (quietest.levelDb as number)) quietest = l
    if ((l.levelDb as number) > (loudest.levelDb as number)) loudest = l
  }
  return { quietest, loudest }
}

/** The seat nearest a point, if one is within SNAP_TO_SEAT_M; for sitting a person down. */
export function seatNear(p: Point, blocks: readonly SeatBlock[]): Seat | null {
  let best: Seat | null = null
  let bestD = SNAP_TO_SEAT_M
  for (const block of blocks) {
    for (const seat of seatsOf(block)) {
      const d = Math.hypot(seat.x - p.x, seat.y - p.y)
      if (d <= bestD) {
        best = seat
        bestD = d
      }
    }
  }
  return best
}
