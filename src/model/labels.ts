/**
 * Which labels fit without overlapping. Used for the level labels above
 * people: when the room is zoomed out they would pile up, so only the ones
 * with room to spare are drawn; zooming in opens up space and more appear.
 * Pure functions only, in whatever units the caller uses.
 */

export interface LabelBox {
  id: string
  /** Centre of the label. */
  x: number
  y: number
  width: number
  height: number
}

/**
 * The ids of the labels to draw. Labels are placed in the order given (put
 * the most important first); a label that would overlap one already placed
 * is skipped.
 */
export function labelsThatFit(boxes: readonly LabelBox[]): Set<string> {
  // Bucket placed labels on a grid the size of the largest label, so each
  // new label only checks its neighbours (fast even with thousands of people).
  const cellW = Math.max(1e-9, ...boxes.map((b) => b.width))
  const cellH = Math.max(1e-9, ...boxes.map((b) => b.height))
  const grid = new Map<string, LabelBox[]>()
  const key = (cx: number, cy: number) => `${cx},${cy}`

  const shown = new Set<string>()
  for (const box of boxes) {
    const cx = Math.floor(box.x / cellW)
    const cy = Math.floor(box.y / cellH)
    let overlaps = false
    for (let dx = -1; dx <= 1 && !overlaps; dx++) {
      for (let dy = -1; dy <= 1 && !overlaps; dy++) {
        for (const other of grid.get(key(cx + dx, cy + dy)) ?? []) {
          if (
            Math.abs(box.x - other.x) < (box.width + other.width) / 2 &&
            Math.abs(box.y - other.y) < (box.height + other.height) / 2
          ) {
            overlaps = true
            break
          }
        }
      }
    }
    if (overlaps) continue
    const bucket = grid.get(key(cx, cy)) ?? []
    bucket.push(box)
    grid.set(key(cx, cy), bucket)
    shown.add(box.id)
  }
  return shown
}
