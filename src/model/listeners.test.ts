import { describe, expect, it } from 'vitest'
import data from '../acoustics/hand-calculations.json'
import example from '../../data/speakers.example.json'
import type { SpeakerModel } from './library'
import {
  createListener,
  DEFAULT_EAR_HEIGHT_M,
  levelsAtListener,
  nextListenerLabel,
  type Listener,
} from './listeners'
import type { PlacedSpeaker } from './speakers'

const models = example.speakers as SpeakerModel[]
const ex12 = models[0] // 97 dB sensitivity, the speaker used in exercises 1, 2 and 7

const speakerAt = (label: string, x: number, y: number, powerW = 100): PlacedSpeaker => ({
  id: label,
  label,
  role: 'main',
  modelId: ex12.id,
  powerW,
  delayMs: 0,
  linkedMainId: null,
  muted: false,
  mount: 'stand',
  performerDistanceM: 1.5,
  x,
  y,
  z: 0,
})
const listenerAt = (x: number, y: number): Listener => ({ id: 'l', label: 'L1', x, y, z: 0 })

function expected(id: string, key: string): number {
  const c = data.cases.find((k) => k.id === id)
  const v = (c?.expected as Record<string, unknown> | undefined)?.[key]
  if (typeof v !== 'number') throw new Error(`No number for ${id}.${key} in hand-calculations.json`)
  return v
}

describe('nextListenerLabel and createListener', () => {
  it('labels people P1, P2, ...', () => {
    expect(nextListenerLabel([])).toBe('P1')
    expect(nextListenerLabel([{ ...listenerAt(0, 0), label: 'P1' }])).toBe('P2')
  })

  it('puts a new person inside the room', () => {
    const l = createListener([], { widthM: 20, lengthM: 30, heightM: 8 }, 'a')
    expect(l).toMatchObject({ label: 'P1', x: 10, y: 7.5 })
  })
})

describe('levelsAtListener', () => {
  it('matches exercise 1 when set up in a room: EX-12, 100 W, listener 8 m away', () => {
    const result = levelsAtListener(listenerAt(3, 12), [speakerAt('S1', 3, 4)], models)
    expect(result.rows[0].distanceM).toBeCloseTo(8, 6)
    expect(Math.abs((result.totalDb ?? NaN) - expected('exercise-1', 'splDb'))).toBeLessThanOrEqual(
      data.tolerance.db,
    )
  })

  it('works out distance on a diagonal (6 m across, 8 m along = 10 m)', () => {
    const result = levelsAtListener(listenerAt(6, 8), [speakerAt('S1', 0, 0)], models)
    expect(result.rows[0].distanceM).toBeCloseTo(10, 6)
  })

  it('measures through the air when the speaker is up high (3 across, 4 along, 12 up = 13 m)', () => {
    const result = levelsAtListener(listenerAt(3, 4), [{ ...speakerAt('S1', 0, 0), z: 12 }], models)
    expect(result.rows[0].distanceM).toBeCloseTo(13, 6)
  })

  it('starts new listeners at seated ear height', () => {
    expect(createListener([], { widthM: 20, lengthM: 30, heightM: 8 }, 'l').z).toBe(DEFAULT_EAR_HEIGHT_M)
  })

  it('combines two equal speakers like exercise 3a (+3 dB)', () => {
    const one = levelsAtListener(listenerAt(10, 8), [speakerAt('S1', 10, 0)], models)
    const two = levelsAtListener(
      listenerAt(10, 8),
      [speakerAt('S1', 10, 0), speakerAt('S2', 10, 16)],
      models,
    )
    expect((two.totalDb ?? NaN) - (one.totalDb ?? NaN)).toBeCloseTo(3.01, 2)
  })

  it('gives a clear problem, not a crash, when the listener stands on a speaker', () => {
    const result = levelsAtListener(listenerAt(5, 5), [speakerAt('S1', 5, 5)], models)
    expect(result.totalDb).toBeNull()
    expect(result.rows[0].splDb).toBeNull()
    expect(result.problem).toContain('S1')
    expect(result.problem).toContain('0 m')
  })

  it('says so when there are no speakers', () => {
    const result = levelsAtListener(listenerAt(5, 5), [], models)
    expect(result.totalDb).toBeNull()
    expect(result.problem).toContain('no speakers')
  })

  it('reports a speaker whose model is missing', () => {
    const lost = { ...speakerAt('S1', 0, 0), modelId: 'gone' }
    const result = levelsAtListener(listenerAt(5, 5), [lost], models)
    expect(result.problem).toContain('missing')
  })
})
