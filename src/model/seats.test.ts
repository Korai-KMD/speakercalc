import { describe, expect, it } from 'vitest'
import example from '../../data/speakers.example.json'
import type { SpeakerModel } from './library'
import { levelsAtListener } from './listeners'
import {
  createSeatBlock,
  fillSeats,
  sitEveryone,
  takenSeatIds,
  keepSeatsInside,
  quietestAndLoudest,
  rowName,
  SEAT_EAR_HEIGHT_M,
  seatLevels,
  seatNear,
  seatsOf,
  type SeatBlock,
} from './seats'
import type { PlacedSpeaker } from './speakers'

const models = example.speakers as SpeakerModel[]
const room = { widthM: 20, lengthM: 30, heightM: 8 }
const block: SeatBlock = {
  id: 'b',
  label: 'Seats 1',
  x: 10,
  y: 10,
  rows: 3,
  seatsPerRow: 4,
  seatSpacingM: 0.5,
  rowSpacingM: 1,
}
const speaker: PlacedSpeaker = {
  id: 's',
  label: 'S1',
  role: 'main',
  modelId: 'example-12-two-way',
  powerW: 100,
  delayMs: 0,
  linkedMainId: null,
  muted: false,
  mount: 'stand',
  performerDistanceM: 1.5,
  x: 10,
  y: 0,
  z: 4,
}

describe('rowName', () => {
  it('names rows A to Z, then AA, AB, ...', () => {
    expect(rowName(0)).toBe('A')
    expect(rowName(25)).toBe('Z')
    expect(rowName(26)).toBe('AA')
    expect(rowName(27)).toBe('AB')
  })
})

describe('seatsOf', () => {
  const seats = seatsOf(block)

  it('has rows × seats per row seats', () => {
    expect(seats).toHaveLength(12)
  })

  it('puts row A seat 1 at the front left, nearest the stage', () => {
    // Block is 4 × 0.5 = 2 m wide and 3 × 1 = 3 m long, centred on (10, 10): front edge 8.5 m, row A centre 9 m.
    expect(seats[0]).toMatchObject({ label: 'Row A, seat 1', x: 9.25, y: 9 })
  })

  it('puts the last seat at the back right', () => {
    expect(seats[11]).toMatchObject({ label: 'Row C, seat 4', x: 10.75, y: 11 })
  })
})

describe('keepSeatsInside', () => {
  it('moves a block back inside the walls', () => {
    const moved = keepSeatsInside({ ...block, x: 0, y: 30 }, room)
    expect(moved.x).toBe(1)
    expect(moved.y).toBe(28.5)
  })

  it('makes a block smaller if it can not fit', () => {
    const tiny = { widthM: 1, lengthM: 2, heightM: 3 }
    expect(keepSeatsInside(block, tiny)).toMatchObject({ seatsPerRow: 2, rows: 2 })
  })

  it('returns the same block when it already fits', () => {
    expect(keepSeatsInside(block, room)).toBe(block)
  })
})

describe('createSeatBlock', () => {
  it('starts with 5 rows of 10 seats called Seats 1, then Seats 2', () => {
    const first = createSeatBlock([], room, 'a')
    expect(first).toMatchObject({ label: 'Seats 1', rows: 5, seatsPerRow: 10 })
    expect(createSeatBlock([first], room, 'b').label).toBe('Seats 2')
  })
})

describe('seatLevels', () => {
  it('gives each seat the same level as a seated listener in that spot', () => {
    const levels = seatLevels(block, [speaker], models)
    const seat = levels[5].seat
    const listener = { id: 'l', label: 'L', x: seat.x, y: seat.y, z: SEAT_EAR_HEIGHT_M }
    expect(levels[5].levelDb).toBeCloseTo(levelsAtListener(listener, [speaker], models).totalDb as number, 6)
  })

  it('has no levels when there are no speakers', () => {
    expect(seatLevels(block, [], models).every((l) => l.levelDb === null)).toBe(true)
  })
})

describe('quietestAndLoudest', () => {
  it('finds the loudest seat at the front and the quietest at the back, for a speaker at the stage', () => {
    const result = quietestAndLoudest(seatLevels(block, [speaker], models))
    expect(result?.loudest.seat.row).toBe('A')
    expect(result?.quietest.seat.row).toBe('C')
  })

  it('is null when no seat has a level', () => {
    expect(quietestAndLoudest(seatLevels(block, [], models))).toBeNull()
  })
})

describe('seatNear', () => {
  it('finds the seat a person is dropped on', () => {
    expect(seatNear({ x: 9.3, y: 9.1 }, [block])?.label).toBe('Row A, seat 1')
  })

  it('finds nothing when the person is not near a seat', () => {
    expect(seatNear({ x: 2, y: 2 }, [block])).toBeNull()
  })

  it('skips a seat someone is already sitting in', () => {
    const seat1 = seatNear({ x: 9.3, y: 9.1 }, [block])
    const next = seatNear({ x: 9.3, y: 9.1 }, [block], new Set([seat1?.id ?? '']))
    expect(next?.id).not.toBe(seat1?.id)
  })
})

describe('sitEveryone', () => {
  const person = (id: string, x: number, y: number) => ({ id, label: id, x, y, z: 1.7 })

  it('gives everyone a different chair, the nearest free one, at seated ear height', () => {
    // Two people standing just in front of row A seat 1.
    const result = sitEveryone([person('a', 9.25, 8), person('b', 9.25, 7.9)], [block])
    const [a, b] = result.listeners
    expect(result.unseated).toBe(0)
    expect(a).toMatchObject({ x: 9.25, y: 9, z: SEAT_EAR_HEIGHT_M }) // nearest takes row A seat 1
    expect(b).toMatchObject({ x: 9.75, y: 9 }) // b takes the next nearest: row A seat 2
  })

  it('leaves people who are already seated where they are', () => {
    const seated = person('a', 10.75, 11)
    const result = sitEveryone([seated, person('b', 10.75, 12)], [block])
    expect(result.listeners[0]).toBe(seated)
    expect(result.listeners[1]).not.toMatchObject({ x: 10.75, y: 11 })
  })

  it('leaves extra people standing when there are not enough chairs', () => {
    const one: SeatBlock = { ...block, rows: 1, seatsPerRow: 1 }
    const result = sitEveryone([person('a', 1, 1), person('b', 2, 2)], [one])
    expect(result.unseated).toBe(1)
  })
})

describe('fillSeats', () => {
  it('puts a new seated person in every free chair, numbered after those already there', () => {
    const existing = { id: 'p1', label: 'P1', x: 9.25, y: 9, z: 1.2 } // in row A seat 1
    let n = 0
    const all = fillSeats([existing], [block], () => `new${++n}`)
    expect(all).toHaveLength(12)
    expect(all[1]).toMatchObject({ label: 'P2', z: SEAT_EAR_HEIGHT_M })
    expect(takenSeatIds(all, [block]).size).toBe(12)
  })
})
