import { describe, expect, it } from 'vitest'
import example from '../../data/speakers.example.json'
import { splAtDistance } from '../acoustics/acoustics'
import type { SpeakerModel } from './library'
import { bandIndex, buildLevelMap, cellSizeFor, LEVEL_BANDS, levelAt } from './levelMap'
import type { PlacedSpeaker } from './speakers'

const models = example.speakers as SpeakerModel[]
const room = { widthM: 20, lengthM: 30, heightM: 8 }
const speaker: PlacedSpeaker = {
  id: 's',
  label: 'S1',
  role: 'main',
  modelId: 'example-12-two-way',
  powerW: 100,
  delayMs: 0,
  linkedMainId: null,
  muted: false,
  mount: 'stand',
  performerDistanceM: 1.5,
  x: 10,
  y: 0,
  z: 4,
}
const EAR_M = 1.2

describe('cellSizeFor', () => {
  it('gives about 60 squares along the longer wall', () => {
    expect(cellSizeFor(room)).toBeCloseTo(0.5, 6)
  })

  it('never goes below 0.25 m in a small room', () => {
    expect(cellSizeFor({ widthM: 3, lengthM: 4, heightM: 8 })).toBe(0.25)
  })
})

describe('buildLevelMap', () => {
  const map = buildLevelMap(room, [speaker], models, EAR_M)

  it('covers the whole room', () => {
    expect(map.cols).toBe(40)
    expect(map.rows).toBe(60)
    expect(map.levels).toHaveLength(40 * 60)
  })

  it('uses the same formula as everywhere else, at each square centre at ear height', () => {
    // Square at column 19, row 15 has its centre at (9.75, 7.75), 1.2 m up; the speaker is 4 m up.
    const d = Math.hypot(9.75 - 10, 7.75 - 0, EAR_M - 4)
    expect(levelAt(map, 9.9, 7.9)).toBeCloseTo(splAtDistance(97, 100, d), 6)
  })

  it('is louder at ear height closer to the speaker (standing under it vs sitting)', () => {
    const standing = buildLevelMap(room, [speaker], models, 1.7)
    expect(levelAt(standing, 10, 1) as number).toBeGreaterThan(levelAt(map, 10, 1) as number)
  })

  it('is louder near the speaker than at the back wall', () => {
    expect(levelAt(map, 10, 1) as number).toBeGreaterThan(levelAt(map, 10, 29) as number)
  })

  it('is empty (null everywhere) with no speakers', () => {
    expect(buildLevelMap(room, [], models, EAR_M).levels.every((v) => v === null)).toBe(true)
  })
})

describe('bandIndex', () => {
  it('puts each level in the right 5 dB band', () => {
    expect(LEVEL_BANDS[bandIndex(60)].label).toBe('under 85')
    expect(LEVEL_BANDS[bandIndex(85)].label).toBe('85–90')
    expect(LEVEL_BANDS[bandIndex(92.4)].label).toBe('90–95')
    expect(LEVEL_BANDS[bandIndex(99.99)].label).toBe('95–100')
    expect(LEVEL_BANDS[bandIndex(130)].label).toBe('100 and over')
  })
})
