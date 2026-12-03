import { describe, expect, it } from 'vitest'
import { gridStepM, snapToGrid } from './grid'

const room = { widthM: 20, lengthM: 30, heightM: 8 }

describe('gridStepM', () => {
  it('is 1 m, then 2 m past 30 m, then 5 m past 60 m', () => {
    expect(gridStepM(room)).toBe(1)
    expect(gridStepM({ ...room, lengthM: 31 })).toBe(2)
    expect(gridStepM({ ...room, widthM: 61 })).toBe(5)
  })
})

describe('snapToGrid', () => {
  it('moves a point to the nearest grid point', () => {
    expect(snapToGrid({ x: 3.4, y: 7.6 }, 1, room)).toEqual({ x: 3, y: 8 })
    expect(snapToGrid({ x: 4.9, y: 5.1 }, 2, room)).toEqual({ x: 4, y: 6 })
  })

  it('never goes past a wall, even when the wall is not on a grid line', () => {
    const odd = { widthM: 9.5, lengthM: 12.4, heightM: 8 }
    expect(snapToGrid({ x: 9.5, y: 12.4 }, 2, odd)).toEqual({ x: 8, y: 12 })
    expect(snapToGrid({ x: -1, y: 0.2 }, 1, odd)).toEqual({ x: 0, y: 0 })
  })
})
