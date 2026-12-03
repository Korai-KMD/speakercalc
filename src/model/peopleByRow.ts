/**
 * People grouped by the row of seats they sit in, for the People by row
 * panel: how many are in each row and the quietest and loudest level there.
 * People not in a seat go in one group at the end. The levels come in
 * already worked out (the same ones as everywhere else). Pure functions only.
 */
import type { Listener } from './listeners'
import { seatFinder, type SeatBlock } from './seats'

export interface PersonInRow {
  listener: Listener
  /** Level they hear, in dB, or null if it can't be worked out. */
  levelDb: number | null
}

export interface RowGroup {
  /** Stable id for the group: "<block id>:<row>", or "standing". */
  key: string
  /** "Seats 1 · Row A", or "Not in a seat". */
  label: string
  /** Front of the row (seat 1) first; people not in a seat in list order. */
  people: PersonInRow[]
  /** Quietest and loudest level in the group, or null when none is known. */
  quietestDb: number | null
  loudestDb: number | null
}

export const STANDING_KEY = 'standing'

function group(key: string, label: string, people: PersonInRow[]): RowGroup {
  const known = people.map((p) => p.levelDb).filter((l): l is number => l !== null)
  return {
    key,
    label,
    people,
    quietestDb: known.length > 0 ? Math.min(...known) : null,
    loudestDb: known.length > 0 ? Math.max(...known) : null,
  }
}

/**
 * Every row that has someone in it, block by block and front row first,
 * then everyone not in a seat. Empty rows are left out.
 */
export function peopleByRow(
  listeners: readonly Listener[],
  blocks: readonly SeatBlock[],
  levels: ReadonlyMap<string, number | null>,
): RowGroup[] {
  const rows = new Map<string, { label: string; people: { person: PersonInRow; seat: number }[] }>()
  const standing: PersonInRow[] = []
  const seatOf = seatFinder(blocks) // built once, then a quick look-up per person
  for (const listener of listeners) {
    const person = { listener, levelDb: levels.get(listener.id) ?? null }
    const seat = seatOf(listener)
    if (!seat) {
      standing.push(person)
      continue
    }
    const key = `${seat.blockId}:${seat.row}`
    const block = blocks.find((b) => b.id === seat.blockId)
    const entry = rows.get(key) ?? { label: `${block?.label || 'Seats'} · Row ${seat.row}`, people: [] }
    entry.people.push({ person, seat: seat.number })
    rows.set(key, entry)
  }
  const blockIndex = new Map(blocks.map((b, i) => [b.id, i]))
  const ordered = [...rows.entries()].sort(([a], [b]) => {
    const [blockA, rowA] = a.split(':')
    const [blockB, rowB] = b.split(':')
    const byBlock = (blockIndex.get(blockA) ?? 0) - (blockIndex.get(blockB) ?? 0)
    if (byBlock !== 0) return byBlock
    // Row names: shorter first (Z before AA), then alphabetical.
    return rowA.length - rowB.length || rowA.localeCompare(rowB)
  })
  const groups = ordered.map(([key, entry]) =>
    group(
      key,
      entry.label,
      entry.people.sort((a, b) => a.seat - b.seat).map((p) => p.person),
    ),
  )
  if (standing.length > 0) groups.push(group(STANDING_KEY, 'Not in a seat', standing))
  return groups
}
