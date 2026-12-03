import { describe, expect, it } from 'vitest'
import data from '../acoustics/hand-calculations.json'
import { delayTime } from '../acoustics/acoustics'
import { delaysAtListener } from './delays'
import type { Listener } from './listeners'
import type { PlacedSpeaker, SpeakerRole } from './speakers'

const speakerAt = (label: string, role: SpeakerRole, x: number, y: number): PlacedSpeaker => ({
  id: label,
  label,
  role,
  modelId: 'example-12-two-way',
  powerW: 100,
  delayMs: 0,
  linkedMainId: null,
  muted: false,
  mount: 'stand',
  performerDistanceM: 1.5,
  x,
  y,
  z: 0,
})
const listener: Listener = { id: 'l', label: 'L1', x: 10, y: 20, z: 0 }

/** Read a case's inputs and expected delay from hand-calculations.json. */
function delayCase(id: string) {
  const c = data.cases.find((k) => k.id === id)
  const inputs = c?.inputs as Record<string, number> | undefined
  const expected = (c?.expected as Record<string, unknown> | undefined)?.delayMs
  if (!inputs || typeof expected !== 'number') throw new Error(`Case ${id} is incomplete`)
  return { inputs, expected }
}

/**
 * Exercises 4 and 5 laid out in a room: the listener at (10, 20), a main
 * speaker straight in front of them at mainDistanceM, and a delay speaker at
 * delayDistanceM.
 */
function exerciseRoom(inputs: Record<string, number>) {
  return [
    speakerAt('Main', 'main', 10, listener.y - inputs.mainDistanceM),
    speakerAt('Delay', 'delay', 10, listener.y - inputs.delayDistanceM),
  ]
}

describe('delaysAtListener', () => {
  for (const id of ['exercise-4', 'exercise-5']) {
    it(`matches ${id} when set up in a room`, () => {
      const { inputs, expected } = delayCase(id)
      const result = delaysAtListener(
        listener,
        exerciseRoom(inputs),
        inputs.temperatureC,
        inputs.offsetMs,
      )
      expect(result.mainDistanceM).toBeCloseTo(inputs.mainDistanceM, 6)
      expect(result.rows[0].delayDistanceM).toBeCloseTo(inputs.delayDistanceM, 6)
      expect(Math.abs(result.rows[0].delayMs - expected)).toBeLessThanOrEqual(data.tolerance.ms)
    })
  }

  it('measures from the nearest main speaker', () => {
    const result = delaysAtListener(
      listener,
      [
        speakerAt('Far main', 'main', 10, 0),
        speakerAt('Near main', 'main', 10, 8),
        speakerAt('Delay', 'delay', 10, 15),
      ],
      20,
      15,
    )
    expect(result.main?.label).toBe('Near main')
    expect(result.mainDistanceM).toBeCloseTo(12, 6)
  })

  it('splits the delay into travel time plus the offset', () => {
    const result = delaysAtListener(listener, exerciseRoom({ mainDistanceM: 20, delayDistanceM: 5 }), 20, 15)
    const row = result.rows[0]
    expect(row.delayMs - row.travelMs).toBeCloseTo(15, 6)
  })

  it('flags a delay speaker further away than the main, and sets 0 ms', () => {
    const result = delaysAtListener(
      listener,
      [speakerAt('Main', 'main', 10, 15), speakerAt('Delay', 'delay', 10, 0)],
      20,
      15,
    )
    expect(result.rows[0].behindMain).toBe(true)
    expect(result.rows[0].delayMs).toBe(0)
  })

  it('gives a delay, with no warning, to a delay speaker a little further away than the main', () => {
    // 1 m further: the travel time is negative but the offset covers it.
    const speakers = [speakerAt('Main', 'main', 10, 10), speakerAt('Delay', 'delay', 10, 9)]
    const row = delaysAtListener(listener, speakers, 20, 15).rows[0]
    expect(row.travelMs).toBeLessThan(0)
    expect(row.behindMain).toBe(false)
    expect(row.delayMs).toBe(delayTime(row.mainDistanceM, row.delayDistanceM, 20, 15))
    expect(row.delayMs).toBeGreaterThan(0)
    expect(row.delayMs - row.travelMs).toBeCloseTo(15, 6)
  })

  it('says so when there is no main speaker', () => {
    const result = delaysAtListener(listener, [speakerAt('Delay', 'delay', 10, 15)], 20, 15)
    expect(result.main).toBeNull()
    expect(result.problem).toContain('main speaker')
  })

  it('says so when there are no delay speakers', () => {
    const result = delaysAtListener(listener, [speakerAt('Main', 'main', 10, 0)], 20, 15)
    expect(result.rows).toHaveLength(0)
    expect(result.problem).toContain('no delay speakers')
  })

  describe('checking the delay set on the speaker', () => {
    const at = (delayMs: number) =>
      delaysAtListener(
        listener,
        [speakerAt('Main', 'main', 10, 0), { ...speakerAt('D', 'delay', 10, 15), delayMs }],
        20,
        15,
      ).rows[0]

    it('with the needed delay set, arrives exactly the offset after the stage', () => {
      const needed = at(0).delayMs
      const row = at(needed)
      expect(row.gapMs).toBeCloseTo(15, 6)
      expect(row.timing).toBe('ok')
    })

    it('with no delay set, arrives before the stage', () => {
      expect(at(0).timing).toBe('early')
    })

    it('with far too much delay, is an echo', () => {
      expect(at(120).timing).toBe('echo')
    })
  })

  it('uses distances through the air when speakers are up high', () => {
    // Main 12 m up and 5 m back: 13 m to the listener's ears, not 5 m.
    const main = { ...speakerAt('Main', 'main', 10, 15), z: 12 }
    const d = speakerAt('D', 'delay', 10, 17)
    const row = delaysAtListener(listener, [main, d], 20, 15).rows[0]
    expect(row.mainDistanceM).toBeCloseTo(13, 6)
    expect(row.delayDistanceM).toBeCloseTo(3, 6)
  })

  it('measures a linked delay speaker from its linked main, not the nearest one', () => {
    const near = speakerAt('Near main', 'main', 10, 8)
    const far = speakerAt('Far main', 'main', 10, 0)
    const d = { ...speakerAt('D', 'delay', 10, 15), linkedMainId: 'Far main' }
    const result = delaysAtListener(listener, [near, far, d], 20, 15)
    expect(result.main?.label).toBe('Near main')
    expect(result.rows[0].main.label).toBe('Far main')
    expect(result.rows[0].mainDistanceM).toBeCloseTo(20, 6)
    expect(result.rows[0].linked).toBe(true)
  })
})
