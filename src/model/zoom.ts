/**
 * Zooming and panning the flat room view. The view is a window onto the
 * whole drawing: zoom 1 shows all of it; zoom 2 shows half the width and
 * half the height. Pure functions only, in drawing units (metres).
 */

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export interface View {
  /** 1 = whole drawing; bigger = closer in. */
  zoom: number
  /** Centre of the window. */
  cx: number
  cy: number
}

export const MIN_ZOOM = 1
export const MAX_ZOOM = 20

/** The view that shows the whole drawing. */
export function fitView(full: Box): View {
  return { zoom: 1, cx: full.x + full.width / 2, cy: full.y + full.height / 2 }
}

/** The view kept inside the drawing: never zoomed out past it, never panned off it. */
export function clampView(full: Box, view: View): View {
  const zoom = Math.min(Math.max(view.zoom, MIN_ZOOM), MAX_ZOOM)
  const halfW = full.width / zoom / 2
  const halfH = full.height / zoom / 2
  return {
    zoom,
    cx: Math.min(Math.max(view.cx, full.x + halfW), full.x + full.width - halfW),
    cy: Math.min(Math.max(view.cy, full.y + halfH), full.y + full.height - halfH),
  }
}

/** The part of the drawing the view shows (for the SVG viewBox). */
export function viewBox(full: Box, view: View): Box {
  const v = clampView(full, view)
  const width = full.width / v.zoom
  const height = full.height / v.zoom
  return { x: v.cx - width / 2, y: v.cy - height / 2, width, height }
}

/**
 * Zoom by a factor (2 = twice as close) around a point, which stays under
 * the pointer, like zooming a map.
 */
export function zoomAt(full: Box, view: View, factor: number, point: { x: number; y: number }): View {
  const current = clampView(full, view)
  const zoom = Math.min(Math.max(current.zoom * factor, MIN_ZOOM), MAX_ZOOM)
  const keep = current.zoom / zoom
  return clampView(full, {
    zoom,
    cx: point.x - (point.x - current.cx) * keep,
    cy: point.y - (point.y - current.cy) * keep,
  })
}

/** Slide the view: the drawing moves by (dx, dy), like dragging a map. */
export function panBy(full: Box, view: View, dx: number, dy: number): View {
  return clampView(full, { ...view, cx: view.cx - dx, cy: view.cy - dy })
}

/**
 * True when everything on screen is inside the room: no wall margin or
 * space outside the room is showing (you have zoomed in past the walls).
 * People's level numbers are only drawn then, so the zoomed-out overview
 * stays clean.
 */
export function onlyRoomVisible(visible: Box, room: { widthM: number; lengthM: number }): boolean {
  const slack = 1e-6
  return (
    visible.x >= -slack &&
    visible.y >= -slack &&
    visible.x + visible.width <= room.widthM + slack &&
    visible.y + visible.height <= room.lengthM + slack
  )
}
