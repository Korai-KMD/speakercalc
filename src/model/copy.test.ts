import { describe, expect, it } from 'vitest'
import { copyListener, copyObject, copySeatBlock, copySpeaker, PASTE_OFFSET_M } from './copy'
import type { Listener } from './listeners'
import type { RoomObject } from './objects'
import { createSeatBlock, seatsOf, type SeatBlock } from './seats'
import type { PlacedSpeaker } from './speakers'

const room = { widthM: 20, lengthM: 30, heightM: 8 }

const speaker = (id: string, label: string, changes: Partial<PlacedSpeaker> = {}): PlacedSpeaker => ({
  id,
  label,
  role: 'main',
  modelId: 'model-a',
  powerW: 250,
  delayMs: 0,
  linkedMainId: null,
  muted: false,
  mount: 'stand',
  performerDistanceM: 1.5,
  x: 5,
  y: 5,
  z: 4,
  ...changes,
})

describe('copySpeaker', () => {
  it('keeps every setting, moves it a little and gives it a new id', () => {
    const m1 = speaker('a', 'M1', { mount: 'hung', muted: true, powerW: 120, z: 7.5 })
    const copy = copySpeaker(m1, [m1], room, 'new')
    expect(copy).toEqual({ ...m1, id: 'new', label: 'M2', x: m1.x + PASTE_OFFSET_M, y: m1.y + PASTE_OFFSET_M })
  })

  it('takes the next free name for its role', () => {
    const list = [speaker('a', 'M1'), speaker('b', 'M2'), speaker('c', 'D4', { role: 'delay' })]
    expect(copySpeaker(list[0], list, room, 'n').label).toBe('M3')
    expect(copySpeaker(list[2], list, room, 'n').label).toBe('D5')
  })

  it('keeps a delay linked to the same main, or drops the link if that main is gone', () => {
    const m1 = speaker('main', 'M1')
    const d1 = speaker('d', 'D1', { role: 'delay', linkedMainId: 'main', delayMs: 20 })
    expect(copySpeaker(d1, [m1, d1], room, 'n').linkedMainId).toBe('main')
    expect(copySpeaker(d1, [d1], room, 'n').linkedMainId).toBeNull()
  })

  it('stays inside the walls when the original is in a corner', () => {
    const corner = speaker('a', 'M1', { x: room.widthM, y: room.lengthM })
    const copy = copySpeaker(corner, [corner], room, 'n')
    expect(copy.x).toBe(room.widthM)
    expect(copy.y).toBe(room.lengthM)
  })
})

describe('copyListener', () => {
  it('keeps the ear height and takes the next name', () => {
    const p3: Listener = { id: 'a', label: 'P3', x: 2, y: 3, z: 1.7 }
    const copy = copyListener(p3, [p3], room, 'n')
    expect(copy).toEqual({ id: 'n', label: 'P4', x: 2 + PASTE_OFFSET_M, y: 3 + PASTE_OFFSET_M, z: 1.7 })
  })
})

describe('copyObject', () => {
  it('keeps the size and adds "copy" to the name', () => {
    const bar: RoomObject = { id: 'a', label: 'Bar', x: 10, y: 10, widthM: 4, lengthM: 2, heightM: 1.1 }
    const copy = copyObject(bar, room, 'n')
    expect(copy).toEqual({ ...bar, id: 'n', label: 'Bar copy', x: 10 + PASTE_OFFSET_M, y: 10 + PASTE_OFFSET_M })
  })

  it('stays inside the walls', () => {
    const stage: RoomObject = { id: 'a', label: 'Stage', x: 16, y: 28, widthM: 8, lengthM: 4, heightM: 1 }
    const copy = copyObject(stage, room, 'n')
    expect(copy.x + copy.widthM / 2).toBeLessThanOrEqual(room.widthM)
    expect(copy.y + copy.lengthM / 2).toBeLessThanOrEqual(room.lengthM)
  })
})

describe('copySeatBlock', () => {
  it('keeps the rows and spacing and takes the next name', () => {
    const block: SeatBlock = { ...createSeatBlock([], room, 'a'), rows: 3, seatsPerRow: 6, seatSpacingM: 0.6 }
    const copy = copySeatBlock(block, [block], room, 'n')
    expect(copy).toEqual({
      ...block,
      id: 'n',
      label: 'Seats 2',
      x: block.x + PASTE_OFFSET_M,
      y: block.y + PASTE_OFFSET_M,
    })
    expect(seatsOf(copy)).toHaveLength(seatsOf(block).length)
  })
})
