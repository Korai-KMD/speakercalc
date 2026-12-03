import { describe, expect, it } from 'vitest'
import type { Listener } from './listeners'
import { peopleByRow, STANDING_KEY } from './peopleByRow'
import { createSeatBlock, seatsOf, type SeatBlock } from './seats'

const room = { widthM: 20, lengthM: 30, heightM: 8 }
const block: SeatBlock = { ...createSeatBlock([], room, 'b1'), rows: 2, seatsPerRow: 3 }
const [a1, a2, a3, b1] = seatsOf(block)
const sitting = (label: string, seat: { x: number; y: number }): Listener => ({
  id: label,
  label,
  x: seat.x,
  y: seat.y,
  z: 1.2,
})

describe('peopleByRow', () => {
  it('groups people by row, front row first and seat 1 first, with the level range', () => {
    const people = [sitting('P1', b1), sitting('P2', a3), sitting('P3', a1)]
    const levels = new Map([
      ['P1', 90],
      ['P2', 93],
      ['P3', 95],
    ])
    const groups = peopleByRow(people, [block], levels)
    expect(groups.map((g) => g.label)).toEqual(['Seats 1 · Row A', 'Seats 1 · Row B'])
    expect(groups[0].people.map((p) => p.listener.label)).toEqual(['P3', 'P2'])
    expect(groups[0].quietestDb).toBe(93)
    expect(groups[0].loudestDb).toBe(95)
  })

  it('puts people not in a seat in one group at the end, and leaves out empty rows', () => {
    const people = [sitting('P1', { x: 1, y: 1 }), sitting('P2', a2)]
    const groups = peopleByRow(people, [block], new Map())
    expect(groups.map((g) => g.key)).toEqual([`${block.id}:A`, STANDING_KEY])
    expect(groups[1].label).toBe('Not in a seat')
    expect(groups[1].quietestDb).toBeNull()
  })

  it('keeps blocks in their order', () => {
    const second: SeatBlock = { ...block, id: 'b2', label: 'Balcony', y: 25 }
    const [front] = seatsOf(second)
    const groups = peopleByRow([sitting('P1', front), sitting('P2', a1)], [block, second], new Map())
    expect(groups.map((g) => g.label)).toEqual(['Seats 1 · Row A', 'Balcony · Row A'])
  })

  it('ignores unknown levels in the range', () => {
    const groups = peopleByRow([sitting('P1', a1), sitting('P2', a2)], [block], new Map([['P1', null], ['P2', 91]]))
    expect(groups[0].quietestDb).toBe(91)
    expect(groups[0].loudestDb).toBe(91)
  })
})
