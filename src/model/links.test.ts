import { describe, expect, it } from 'vitest'
import data from '../acoustics/hand-calculations.json'
import { delaysAtListener } from './delays'
import { linkInfo, nearestMainTo, syncLinkedDelays } from './links'
import type { Listener } from './listeners'
import type { PlacedSpeaker, SpeakerRole } from './speakers'

const speakerAt = (
  label: string,
  role: SpeakerRole,
  x: number,
  y: number,
  linkedMainId: string | null = null,
): PlacedSpeaker => ({
  id: label,
  label,
  role,
  modelId: 'example-12-two-way',
  powerW: 100,
  delayMs: 0,
  linkedMainId,
  muted: false,
  mount: 'stand',
  performerDistanceM: 1.5,
  x,
  y,
  z: 0,
})

const main = speakerAt('Main', 'main', 10, 0)
const linked = speakerAt('D', 'delay', 10, 15, 'Main')
const exercise4 = data.cases.find((c) => c.id === 'exercise-4')!

describe('linkInfo', () => {
  it('times the delay speaker to its main: distance between them ÷ c + offset', () => {
    const info = linkInfo(linked, [main, linked], 20, 15)
    expect(info?.distanceM).toBeCloseTo(15, 6)
    // Same as exercise 4 (20 m − 5 m = 15 m between the speakers, 20 °C, 15 ms).
    expect(Math.abs((info?.delayMs ?? NaN) - (exercise4.expected.delayMs as number))).toBeLessThanOrEqual(
      data.tolerance.ms,
    )
  })

  it('is null for a speaker that is not linked', () => {
    expect(linkInfo(speakerAt('D', 'delay', 10, 15), [main], 20, 15)).toBeNull()
  })
})

describe('syncLinkedDelays', () => {
  it('sets a linked speaker\'s delay, so listeners in line behind it hear it the offset after the stage', () => {
    const synced = syncLinkedDelays([main, linked], 20, 15)
    const listener: Listener = { id: 'l', label: 'L1', x: 10, y: 20, z: 0 }
    const row = delaysAtListener(listener, synced, 20, 15).rows[0]
    expect(row.gapMs).toBeCloseTo(15, 6)
  })

  it('follows when a speaker moves or the air warms up', () => {
    const before = syncLinkedDelays([main, linked], 20, 15)[1].delayMs
    const moved = syncLinkedDelays([main, { ...linked, y: 20 }], 20, 15)[1].delayMs
    const hot = syncLinkedDelays([main, linked], 35, 15)[1].delayMs
    expect(moved).toBeGreaterThan(before)
    expect(hot).toBeLessThan(before)
  })

  it('leaves unlinked speakers alone, and returns the same list when nothing changes', () => {
    const list = [main, { ...speakerAt('D', 'delay', 10, 15), delayMs: 12 }]
    expect(syncLinkedDelays(list, 20, 15)).toBe(list)
  })

  it('drops the link when the main is deleted or becomes a delay speaker', () => {
    expect(syncLinkedDelays([linked], 20, 15)[0].linkedMainId).toBeNull()
    const demoted = { ...main, role: 'delay' as const }
    expect(syncLinkedDelays([demoted, linked], 20, 15)[1].linkedMainId).toBeNull()
  })
})

describe('nearestMainTo', () => {
  it('finds the main speaker closest to a delay speaker (what auto-align links to)', () => {
    const left = speakerAt('L', 'main', 2, 0)
    const right = speakerAt('R', 'main', 18, 0)
    expect(nearestMainTo(speakerAt('D', 'delay', 15, 12), [left, right])?.label).toBe('R')
  })

  it('is null when there is no main speaker', () => {
    expect(nearestMainTo(linked, [linked])).toBeNull()
  })
})
