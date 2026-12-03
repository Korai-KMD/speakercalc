import { describe, expect, it } from 'vitest'
import {
  createObject,
  DEFAULT_OBJECT_HEIGHT_M,
  keepObjectInside,
  nextObjectLabel,
  type RoomObject,
} from './objects'

const room = { widthM: 20, lengthM: 30, heightM: 8 }
const obj = (x: number, y: number, widthM = 4, lengthM = 2): RoomObject => ({
  id: 'o',
  label: 'Bar',
  x,
  y,
  widthM,
  lengthM,
  heightM: 1,
})

describe('nextObjectLabel', () => {
  it('calls the first object Stage, then numbers the rest', () => {
    expect(nextObjectLabel([])).toBe('Stage')
    expect(nextObjectLabel([{ ...obj(5, 5), label: 'Stage' }])).toBe('Object 2')
  })

  it('never repeats a name still in use after a delete', () => {
    // Stage, Object 2, Object 3, then Object 2 was deleted.
    const left = [{ ...obj(5, 5), label: 'Stage' }, { ...obj(9, 9), label: 'Object 3' }]
    expect(nextObjectLabel(left)).toBe('Object 4')
  })
})

describe('createObject', () => {
  it('puts the first object, a stage, against the bottom wall in the middle', () => {
    expect(createObject([], room, 'a')).toEqual({
      id: 'a',
      label: 'Stage',
      x: 10,
      y: 2,
      widthM: 8,
      lengthM: 4,
      heightM: DEFAULT_OBJECT_HEIGHT_M,
    })
  })

  it('is never taller than the ceiling', () => {
    const tall = { ...obj(5, 5), heightM: 12 }
    expect(keepObjectInside(tall, room).heightM).toBe(room.heightM)
  })

  it('makes the stage fit a small room', () => {
    const s = createObject([], { widthM: 5, lengthM: 3, heightM: 8 }, 'a')
    expect(s).toMatchObject({ widthM: 5, lengthM: 3, x: 2.5, y: 1.5 })
  })
})

describe('keepObjectInside', () => {
  it('leaves an object that fits where it is', () => {
    const o = obj(10, 10)
    expect(keepObjectInside(o, room)).toBe(o)
  })

  it('moves an object so its edges are inside the walls, not just its centre', () => {
    expect(keepObjectInside(obj(19.5, 0.2), room)).toMatchObject({ x: 18, y: 1 })
  })

  it('shrinks an object bigger than the room', () => {
    expect(keepObjectInside(obj(10, 10, 50, 2), room)).toMatchObject({ widthM: 20, x: 10 })
  })
})
