import { describe, expect, it } from 'vitest'
import example from '../../data/speakers.example.json'
import data from '../acoustics/hand-calculations.json'
import { speedOfSound, splAtDistance } from '../acoustics/acoustics'
import { delaysAtListener } from './delays'
import type { SpeakerModel } from './library'
import type { Listener } from './listeners'
import type { PlacedSpeaker, SpeakerRole } from './speakers'
import { arrivals, cycleLengthMs, emitTimes, ringsAt, strengthOf } from './waves'

const models = example.speakers as SpeakerModel[]
const speakerAt = (label: string, role: SpeakerRole, x: number, y: number): PlacedSpeaker => ({
  id: label,
  label,
  role,
  modelId: 'example-12-two-way', // 97 dB
  powerW: 100,
  x,
  y,
})
// Exercise 4 laid out in a room: main 20 m from the listener, delay speaker 5 m.
const listener: Listener = { id: 'l', label: 'L1', x: 10, y: 20 }
const main = speakerAt('Main', 'main', 10, 0)
const delay = speakerAt('Delay', 'delay', 10, 15)
const speakers = [main, delay]
const c = speedOfSound(20)
const delays = delaysAtListener(listener, speakers, 20, 15)

describe('emitTimes', () => {
  it('fires mains at 0 and delay speakers after their delay', () => {
    const t = emitTimes(speakers, delays, true)
    expect(t.get('Main')).toBe(0)
    expect(t.get('Delay')).toBeCloseTo(delays.rows[0].delayMs, 6)
  })

  it('fires everything at 0 when delays are off', () => {
    expect(emitTimes(speakers, delays, false).get('Delay')).toBe(0)
  })
})

describe('ringsAt', () => {
  const emit = emitTimes(speakers, delays, true)

  it('grows at the speed of sound: 10 ms after firing, the ring is c × 0.01 m wide', () => {
    const ring = ringsAt(10, speakers, models, emit, c).find((r) => r.speaker.id === 'Main')
    expect(ring?.radiusM).toBeCloseTo(c * 0.01, 6)
  })

  it('has no ring before a speaker has fired', () => {
    expect(ringsAt(10, speakers, models, emit, c).some((r) => r.speaker.id === 'Delay')).toBe(false)
  })

  it('gets weaker as it spreads, using the same level formula as everywhere else', () => {
    const ring = ringsAt(20, speakers, models, emit, c).find((r) => r.speaker.id === 'Main')!
    expect(ring.levelDb).toBeCloseTo(splAtDistance(97, 100, ring.radiusM), 6)
    const later = ringsAt(40, speakers, models, emit, c).find((r) => r.speaker.id === 'Main')!
    expect(later.strength).toBeLessThan(ring.strength)
  })
})

describe('strengthOf', () => {
  it('runs from 0 at 70 dB to 1 at 120 dB', () => {
    expect(strengthOf(60)).toBe(0)
    expect(strengthOf(95)).toBeCloseTo(0.5, 6)
    expect(strengthOf(130)).toBe(1)
  })
})

describe('arrivals', () => {
  it('with delays on, the main arrives first and the delay speaker exactly the offset later', () => {
    const list = arrivals(listener, speakers, models, emitTimes(speakers, delays, true), c)
    expect(list.map((a) => a.speaker.id)).toEqual(['Main', 'Delay'])
    expect(list[1].arrivalMs - list[0].arrivalMs).toBeCloseTo(15, 6)
    // The delay speaker's clap arrives at the exercise 4 delay plus its own 5 m of travel.
    const ex4 = data.cases.find((k) => k.id === 'exercise-4')!.expected.delayMs as number
    expect(Math.abs(list[1].arrivalMs - (ex4 + (5 / c) * 1000))).toBeLessThanOrEqual(
      data.tolerance.ms,
    )
  })

  it('with delays off, the nearby delay speaker arrives first: the echo problem', () => {
    const list = arrivals(listener, speakers, models, emitTimes(speakers, delays, false), c)
    expect(list[0].speaker.id).toBe('Delay')
  })
})

describe('cycleLengthMs', () => {
  it('lasts until the last ring has crossed the whole room', () => {
    const emit = new Map([['a', 0], ['b', 30]])
    expect(cycleLengthMs({ widthM: 30, lengthM: 40 }, emit, 343.42)).toBeCloseTo(
      30 + (50 / 343.42) * 1000,
      6,
    )
  })
})
