import { describe, expect, it } from 'vitest'
import example from '../../data/speakers.example.json'
import data from '../acoustics/hand-calculations.json'
import { foldbackLevels, performerLevel } from './foldback'
import type { SpeakerModel } from './library'
import { levelsAtListener } from './listeners'
import { audienceSpeakers, createSpeaker, type PlacedSpeaker } from './speakers'

const models = example.speakers as SpeakerModel[]
const ex12 = models[0] // 97 dB, as in exercise 1
const room = { widthM: 20, lengthM: 30, heightM: 8 }
const wedge = (performerDistanceM: number, extra: Partial<PlacedSpeaker> = {}): PlacedSpeaker => ({
  ...createSpeaker([], 'foldback', ex12, room, 'w'),
  powerW: 100,
  performerDistanceM,
  ...extra,
})

function expected(id: string, key: string): number {
  const c = data.cases.find((k) => k.id === id)
  const v = (c?.expected as Record<string, unknown> | undefined)?.[key]
  if (typeof v !== 'number') throw new Error(`No number for ${id}.${key}`)
  return v
}

describe('performerLevel', () => {
  it('uses the same SPL formula: exercise 1 (EX-12, 100 W, 8 m) as a wedge 8 m from the performer', () => {
    const level = performerLevel(wedge(8), models)
    expect(Math.abs((level.splDb ?? NaN) - expected('exercise-1', 'splDb'))).toBeLessThanOrEqual(
      data.tolerance.db,
    )
  })

  it('gives a clear problem, not a crash, for a 0 m performer distance', () => {
    const level = performerLevel(wedge(0), models)
    expect(level.splDb).toBeNull()
    expect(level.problem).toContain('more than 0 m')
  })
})

describe('foldbackLevels', () => {
  it('lists only foldback wedges that are switched on', () => {
    const main = createSpeaker([], 'main', ex12, room, 'm')
    const list = foldbackLevels([main, wedge(1.5), wedge(1.5, { id: 'off', muted: true })], models)
    expect(list.map((l) => l.speaker.id)).toEqual(['w'])
  })
})

describe('audienceSpeakers', () => {
  it('leaves foldback out of what the audience hears', () => {
    const main = createSpeaker([], 'main', ex12, room, 'm')
    const listener = { id: 'l', label: 'P1', x: 10, y: 20, z: 1.2 }
    const withWedge = levelsAtListener(listener, audienceSpeakers([main, wedge(1.5)]), models)
    const mainOnly = levelsAtListener(listener, [main], models)
    expect(withWedge.totalDb).toBe(mainOnly.totalDb)
  })
})
