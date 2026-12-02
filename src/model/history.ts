/**
 * Undo and redo. Keeps earlier versions of the plan. Pure functions only.
 *
 * Changes that belong together (one drag, typing in one box, holding an
 * arrow key) share a group name. A change in the same group as the last one,
 * within GROUP_WINDOW_MS of it, does not add a new undo step.
 */

export interface History<T> {
  past: T[]
  present: T
  future: T[]
  lastGroup: string | null
  lastTime: number
}

/** Most undo steps kept. */
export const MAX_UNDO_STEPS = 100
/** Changes in the same group closer together than this are one undo step. */
export const GROUP_WINDOW_MS = 1000

export function startHistory<T>(present: T): History<T> {
  return { past: [], present, future: [], lastGroup: null, lastTime: 0 }
}

/** Record a change. `group` joins it to the previous change; null always makes a new step. */
export function record<T>(h: History<T>, next: T, group: string | null, now: number): History<T> {
  if (next === h.present) return h
  const sameStep = group !== null && group === h.lastGroup && now - h.lastTime < GROUP_WINDOW_MS
  return {
    past: sameStep ? h.past : [...h.past, h.present].slice(-MAX_UNDO_STEPS),
    present: next,
    future: [],
    lastGroup: group,
    lastTime: now,
  }
}

export function undo<T>(h: History<T>): History<T> {
  if (h.past.length === 0) return h
  return {
    past: h.past.slice(0, -1),
    present: h.past[h.past.length - 1],
    future: [h.present, ...h.future],
    lastGroup: null,
    lastTime: 0,
  }
}

export function redo<T>(h: History<T>): History<T> {
  if (h.future.length === 0) return h
  return {
    past: [...h.past, h.present],
    present: h.future[0],
    future: h.future.slice(1),
    lastGroup: null,
    lastTime: 0,
  }
}
