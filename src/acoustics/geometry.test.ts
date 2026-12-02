import { describe, expect, it } from 'vitest'
import { clampHeight, clampToRoom, closestPointOnSegment, distance, distance3d } from './geometry'

describe('distance', () => {
  it('is 5 m across a 3 m by 4 m right triangle', () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBeCloseTo(5, 6)
  })

  it('is 0 m from a point to itself', () => {
    expect(distance({ x: 2, y: 7 }, { x: 2, y: 7 })).toBe(0)
  })

  it('is the same in both directions', () => {
    const a = { x: 1, y: 1 }
    const b = { x: 6, y: 13 }
    expect(distance(a, b)).toBeCloseTo(distance(b, a), 6)
  })
})

describe('clampToRoom', () => {
  const room = { widthM: 20, lengthM: 30, heightM: 8 }

  it('leaves a point inside the room where it is', () => {
    expect(clampToRoom({ x: 5, y: 12 }, room)).toEqual({ x: 5, y: 12 })
  })

  it('pulls a point past the walls back onto them', () => {
    expect(clampToRoom({ x: -3, y: 31 }, room)).toEqual({ x: 0, y: 30 })
    expect(clampToRoom({ x: 25, y: -1 }, room)).toEqual({ x: 20, y: 0 })
  })
})

describe('closestPointOnSegment', () => {
  const a = { x: 0, y: 0 }
  const b = { x: 0, y: 10 }

  it('drops a point straight onto the line', () => {
    expect(closestPointOnSegment({ x: 4, y: 6 }, a, b)).toEqual({ x: 0, y: 6 })
  })

  it('stops at the ends of the line', () => {
    expect(closestPointOnSegment({ x: 1, y: -5 }, a, b)).toEqual({ x: 0, y: 0 })
    expect(closestPointOnSegment({ x: 1, y: 15 }, a, b)).toEqual({ x: 0, y: 10 })
  })

  it('can stop short of the far end', () => {
    expect(closestPointOnSegment({ x: 1, y: 15 }, a, b, 0.9)).toEqual({ x: 0, y: 9 })
  })
})

describe('distance3d', () => {
  it('is 13 m for a 3 m by 4 m by 12 m box corner to corner', () => {
    expect(distance3d({ x: 0, y: 0, z: 0 }, { x: 3, y: 4, z: 12 })).toBeCloseTo(13, 6)
  })

  it('is the floor distance when both points are at the same height', () => {
    const a = { x: 1, y: 2, z: 4 }
    const b = { x: 7, y: 10, z: 4 }
    expect(distance3d(a, b)).toBeCloseTo(distance(a, b), 6)
  })

  it('is longer than the floor distance when the heights differ', () => {
    expect(distance3d({ x: 0, y: 0, z: 4 }, { x: 0, y: 20, z: 1.2 })).toBeGreaterThan(20)
  })
})

describe('clampHeight', () => {
  const room = { widthM: 20, lengthM: 30, heightM: 8 }

  it('keeps a height between the floor and the ceiling', () => {
    expect(clampHeight(3, room)).toBe(3)
    expect(clampHeight(-1, room)).toBe(0)
    expect(clampHeight(9, room)).toBe(8)
  })
})
