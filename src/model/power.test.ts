import { describe, expect, it } from 'vitest'
import example from '../../data/speakers.example.json'
import { splAtDistance } from '../acoustics/acoustics'
import type { SpeakerModel } from './library'
import type { Listener } from './listeners'
import { powerNeeds } from './power'
import type { PlacedSpeaker } from './speakers'

const models = example.speakers as SpeakerModel[]
const ex12 = models[0] // 97 dB, rated 300 W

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
const listenerAt = (label: string, x: number, y: number): Listener => ({ id: label, label, x, y, z: 0 })

describe('powerNeeds', () => {
  it('gives the power that reaches target + headroom at the furthest covered listener', () => {
    const [row] = powerNeeds(
      [speakerAt('S1', 10, 0)],
      [listenerAt('L1', 10, 4), listenerAt('L2', 10, 8)],
      models,
      95,
      6,
    )
    expect(row.furthest?.listener.label).toBe('L2')
    expect(row.furthest?.distanceM).toBeCloseTo(8, 6)
    // That power, put back into the level formula, gives exactly 95 + 6 dB at 8 m.
    expect(splAtDistance(97, row.neededW as number, 8)).toBeCloseTo(101, 6)
  })

  it('gives each listener to their nearest speaker', () => {
    const rows = powerNeeds(
      [speakerAt('Front', 10, 0), speakerAt('Back', 10, 20)],
      [listenerAt('L1', 10, 5), listenerAt('L2', 10, 18)],
      models,
      95,
    )
    expect(rows[0].covers.map((l) => l.label)).toEqual(['L1'])
    expect(rows[1].covers.map((l) => l.label)).toEqual(['L2'])
  })

  it('says ok when the current power setting is enough', () => {
    // 97 + 10·log10(100) − 20·log10(2) = 110.98 dB at 2 m, above 95 + 6.
    const [row] = powerNeeds([speakerAt('S1', 0, 0)], [listenerAt('L1', 0, 2)], models, 95)
    expect(row.status).toBe('ok')
  })

  it('asks to raise the power when the model can do it but the setting is too low', () => {
    const [row] = powerNeeds([speakerAt('S1', 0, 0, 10)], [listenerAt('L1', 0, 8)], models, 95)
    expect(row.status).toBe('raise')
    expect(row.suggestedW).toBe(Math.ceil(row.neededW as number))
  })

  it('warns when even full rated power is not enough, and caps the suggestion at the rating', () => {
    const [row] = powerNeeds([speakerAt('S1', 0, 0)], [listenerAt('L1', 0, 40)], models, 100)
    expect(row.status).toBe('over-rating')
    expect(row.neededW as number).toBeGreaterThan(300)
    expect(row.suggestedW).toBe(300)
  })

  it('notes a speaker that covers no listeners', () => {
    const rows = powerNeeds(
      [speakerAt('Near', 0, 0), speakerAt('Far', 0, 30)],
      [listenerAt('L1', 0, 1)],
      models,
      95,
    )
    expect(rows[1].status).toBe('no-listeners')
  })

  it('reports a listener standing on the speaker instead of crashing', () => {
    const [row] = powerNeeds([speakerAt('S1', 3, 3)], [listenerAt('L1', 3, 3)], models, 95)
    expect(row.status).toBe('problem')
    expect(row.problem).toContain('0 m')
  })
})
