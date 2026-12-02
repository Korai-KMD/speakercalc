import { describe, expect, it } from 'vitest'
import { clampView, fitView, MAX_ZOOM, onlyRoomVisible, panBy, viewBox, zoomAt } from './zoom'

const full = { x: -2, y: -2, width: 24, height: 34 }

describe('fitView and viewBox', () => {
  it('shows the whole drawing at zoom 1', () => {
    expect(viewBox(full, fitView(full))).toEqual(full)
  })

  it('shows half the width and height at zoom 2', () => {
    const box = viewBox(full, { ...fitView(full), zoom: 2 })
    expect(box.width).toBe(12)
    expect(box.height).toBe(17)
  })
})

describe('zoomAt', () => {
  it('keeps the point under the pointer still', () => {
    const point = { x: 3, y: 5 }
    const before = viewBox(full, fitView(full))
    const after = viewBox(full, zoomAt(full, fitView(full), 2, point))
    // The point is the same fraction of the way across the window before and after.
    expect((point.x - after.x) / after.width).toBeCloseTo((point.x - before.x) / before.width, 6)
    expect((point.y - after.y) / after.height).toBeCloseTo((point.y - before.y) / before.height, 6)
  })

  it('never zooms out past the whole drawing or in past the limit', () => {
    expect(zoomAt(full, fitView(full), 0.5, { x: 0, y: 0 }).zoom).toBe(1)
    expect(zoomAt(full, fitView(full), 1000, { x: 0, y: 0 }).zoom).toBe(MAX_ZOOM)
  })
})

describe('panBy and clampView', () => {
  it('moves the view the opposite way to the drag', () => {
    const zoomed = { ...fitView(full), zoom: 2 }
    expect(panBy(full, zoomed, 1, 0).cx).toBeCloseTo(zoomed.cx - 1, 6)
  })

  it('never slides off the edge of the drawing', () => {
    const zoomed = { ...fitView(full), zoom: 2 }
    const box = viewBox(full, panBy(full, zoomed, 1000, 1000))
    expect(box.x).toBeCloseTo(full.x, 6)
    expect(box.y).toBeCloseTo(full.y, 6)
  })

  it('cannot pan at all when showing the whole drawing', () => {
    expect(clampView(full, { ...fitView(full), cx: 100 })).toEqual(fitView(full))
  })
})

describe('onlyRoomVisible', () => {
  // The drawing is the 20 × 30 m room plus a 2 m margin all round.
  const room = { widthM: 20, lengthM: 30 }

  it('is false for the whole drawing, where the space outside the walls shows', () => {
    expect(onlyRoomVisible(viewBox(full, fitView(full)), room)).toBe(false)
  })

  it('is true once zoomed in so the screen shows only the room', () => {
    const zoomed = zoomAt(full, fitView(full), 3, { x: 10, y: 15 })
    expect(onlyRoomVisible(viewBox(full, zoomed), room)).toBe(true)
  })

  it('is false again when panned so a wall and the outside come into view', () => {
    const zoomed = zoomAt(full, fitView(full), 3, { x: 10, y: 15 })
    expect(onlyRoomVisible(viewBox(full, panBy(full, zoomed, 100, 0)), room)).toBe(false)
  })
})
