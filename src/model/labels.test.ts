import { describe, expect, it } from 'vitest'
import { labelsThatFit, type LabelBox } from './labels'

const box = (id: string, x: number, y: number, width = 2, height = 1): LabelBox => ({
  id,
  x,
  y,
  width,
  height,
})

describe('labelsThatFit', () => {
  it('shows every label when none overlap', () => {
    expect(labelsThatFit([box('a', 0, 0), box('b', 5, 0), box('c', 0, 5)])).toEqual(
      new Set(['a', 'b', 'c']),
    )
  })

  it('skips a label that would overlap one already placed, keeping the first', () => {
    expect(labelsThatFit([box('first', 0, 0), box('second', 1, 0.5)])).toEqual(new Set(['first']))
  })

  it('shows labels that only touch edges', () => {
    expect(labelsThatFit([box('a', 0, 0), box('b', 2, 0)]).size).toBe(2)
  })

  it('shows more labels when the same people are spread further apart (zoomed in)', () => {
    const row = (gap: number) => Array.from({ length: 10 }, (_, i) => box(`p${i}`, i * gap, 0))
    const zoomedOut = labelsThatFit(row(0.5)).size
    const zoomedIn = labelsThatFit(row(2)).size
    expect(zoomedIn).toBe(10)
    expect(zoomedOut).toBeLessThan(zoomedIn)
  })

  it('checks neighbours across grid cells, not just its own', () => {
    // Different grid cells (cell = 2 wide) but still overlapping.
    expect(labelsThatFit([box('a', 1.9, 0), box('b', 2.1, 0)]).size).toBe(1)
  })
})
