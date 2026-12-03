import { describe, expect, it } from 'vitest'
import data from '../acoustics/hand-calculations.json'
import { distance } from '../acoustics/geometry'
import { alignInLineAndTime, setAllDelays } from './align'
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
const main = speakerAt('Main', 'main', 10, 0)

describe('alignInLineAndTime', () => {
  it('moves the delay speaker the shortest way onto the line from main to listener', () => {
    const a = alignInLineAndTime(speakerAt('D', 'delay', 14, 15), main, listener, 20, 15)
    expect(a.x).toBeCloseTo(10, 6)
    expect(a.y).toBeCloseTo(15, 6)
  })

  it('then sets the delay: exercise 4 (main 20 m, delay 5 m, 20 °C, 15 ms)', () => {
    const a = alignInLineAndTime(speakerAt('D', 'delay', 14, 15), main, listener, 20, 15)
    const expected = data.cases.find((c) => c.id === 'exercise-4')!.expected.delayMs as number
    expect(Math.abs(a.delayMs - expected)).toBeLessThanOrEqual(data.tolerance.ms)
  })

  it('makes the delay speaker arrive exactly the offset after the stage once applied', () => {
    const d = speakerAt('D', 'delay', 3, 12)
    const a = alignInLineAndTime(d, main, listener, 20, 15)
    const row = delaysAtListener(listener, [main, { ...d, ...a }], 20, 15).rows[0]
    expect(row.gapMs).toBeCloseTo(15, 6)
    expect(row.timing).toBe('ok')
  })

  it('keeps the speaker\'s height and still lands exactly the offset after the stage', () => {
    const highMain = { ...main, z: 6 }
    const ears = { ...listener, z: 1.2 }
    const d = { ...speakerAt('D', 'delay', 3, 12), z: 3 }
    const a = alignInLineAndTime(d, highMain, ears, 20, 15)
    const row = delaysAtListener(ears, [highMain, { ...d, ...a }], 20, 15).rows[0]
    expect({ ...d, ...a }.z).toBe(3)
    expect(row.gapMs).toBeCloseTo(15, 6)
  })

  it('stops at least 1 m short of the listener, even if the speaker was behind them', () => {
    const a = alignInLineAndTime(speakerAt('D', 'delay', 10, 28), main, listener, 20, 15)
    expect(distance(a, listener)).toBeCloseTo(1, 6)
  })
})

describe('setAllDelays', () => {
  it('sets every delay speaker to the needed delay and leaves mains and positions alone', () => {
    const speakers = [main, speakerAt('D1', 'delay', 10, 15), speakerAt('D2', 'delay', 4, 10)]
    const delays = delaysAtListener(listener, speakers, 20, 15)
    const updated = setAllDelays(speakers, delays)
    expect(updated[0]).toBe(main)
    expect(updated[1].delayMs).toBeCloseTo(delays.rows[0].delayMs, 6)
    expect(updated[2].delayMs).toBeCloseTo(delays.rows[1].delayMs, 6)
    expect(updated[2].x).toBe(4)
  })
})
