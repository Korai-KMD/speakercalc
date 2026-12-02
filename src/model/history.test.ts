import { describe, expect, it } from 'vitest'
import { GROUP_WINDOW_MS, MAX_UNDO_STEPS, record, redo, startHistory, undo } from './history'

describe('history', () => {
  it('undoes and redoes a change', () => {
    let h = record(startHistory('a'), 'b', null, 0)
    h = undo(h)
    expect(h.present).toBe('a')
    h = redo(h)
    expect(h.present).toBe('b')
  })

  it('does nothing when there is nothing to undo or redo', () => {
    const h = startHistory('a')
    expect(undo(h)).toBe(h)
    expect(redo(h)).toBe(h)
  })

  it('treats a whole drag as one step', () => {
    let h = startHistory(0)
    h = record(h, 1, 'drag:s1', 0)
    h = record(h, 2, 'drag:s1', 16)
    h = record(h, 3, 'drag:s1', 32)
    expect(undo(h).present).toBe(0)
  })

  it('starts a new step after a pause, or for a different group', () => {
    let h = startHistory(0)
    h = record(h, 1, 'drag:s1', 0)
    h = record(h, 2, 'drag:s1', GROUP_WINDOW_MS + 1)
    h = record(h, 3, 'drag:s2', GROUP_WINDOW_MS + 2)
    expect(undo(h).present).toBe(2)
    expect(undo(undo(h)).present).toBe(1)
  })

  it('forgets the redo list after a new change', () => {
    let h = record(startHistory('a'), 'b', null, 0)
    h = undo(h)
    h = record(h, 'c', null, 1)
    expect(h.future).toHaveLength(0)
    expect(redo(h).present).toBe('c')
  })

  it(`keeps at most ${MAX_UNDO_STEPS} steps`, () => {
    let h = startHistory(0)
    for (let i = 1; i <= MAX_UNDO_STEPS + 20; i++) h = record(h, i, null, i)
    expect(h.past).toHaveLength(MAX_UNDO_STEPS)
  })
})
