import { describe, expect, it } from 'vitest'
import { distance3d } from '../acoustics/geometry'
import {
  defaultCamera,
  gridStepFor,
  markerScale,
  roomCentre,
  roomClipPlanes,
  toWorld,
} from './view3d'

const room = { widthM: 20, lengthM: 30, heightM: 8 }

describe('toWorld', () => {
  it('puts height up and the length going away from the stage', () => {
    expect(toWorld({ x: 3, y: 10, z: 4 })).toEqual({ x: 3, y: 4, z: -10 })
  })

  it('keeps distances the same, so the picture is to scale', () => {
    const a = { x: 1, y: 2, z: 3 }
    const b = { x: 7, y: 11, z: 0.5 }
    const wa = toWorld(a)
    const wb = toWorld(b)
    const worldDistance = Math.hypot(wb.x - wa.x, wb.y - wa.y, wb.z - wa.z)
    expect(worldDistance).toBeCloseTo(distance3d(a, b), 6)
  })
})

describe('defaultCamera', () => {
  const view = defaultCamera(room)

  it('looks at the middle of the room', () => {
    expect(view.target).toEqual(roomCentre(room))
  })

  it('starts above the ceiling and behind the back wall, outside the room', () => {
    expect(view.position.y).toBeGreaterThan(room.heightM)
    expect(view.position.z).toBeLessThan(-room.lengthM)
  })
})

describe('markerScale and gridStepFor', () => {
  it('keeps real sizes in normal rooms and enlarges markers in huge ones', () => {
    expect(markerScale(room)).toBe(1)
    expect(markerScale({ widthM: 60, lengthM: 120, heightM: 20 })).toBe(4)
  })

  it('uses a coarser floor grid in big rooms', () => {
    expect(gridStepFor(room)).toBe(1)
    expect(gridStepFor({ widthM: 60, lengthM: 120, heightM: 20 })).toBe(5)
  })
})

describe('roomClipPlanes', () => {
  const keeps = (p: { x: number; y: number; z: number }) =>
    roomClipPlanes(room).every((pl) => {
      const w = toWorld(p)
      return pl.normal.x * w.x + pl.normal.y * w.y + pl.normal.z * w.z + pl.constant >= 0
    })

  it('keeps everything inside the room, walls included', () => {
    expect(keeps({ x: 10, y: 15, z: 4 })).toBe(true)
    expect(keeps({ x: 0, y: 0, z: 0 })).toBe(true)
    expect(keeps({ x: 20, y: 30, z: 8 })).toBe(true)
  })

  it('cuts off anything past a wall, under the floor or above the ceiling', () => {
    expect(keeps({ x: -0.1, y: 15, z: 4 })).toBe(false)
    expect(keeps({ x: 20.1, y: 15, z: 4 })).toBe(false)
    expect(keeps({ x: 10, y: -0.1, z: 4 })).toBe(false)
    expect(keeps({ x: 10, y: 30.1, z: 4 })).toBe(false)
    expect(keeps({ x: 10, y: 15, z: -0.1 })).toBe(false)
    expect(keeps({ x: 10, y: 15, z: 8.1 })).toBe(false)
  })
})
