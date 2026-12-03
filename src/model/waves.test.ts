import { describe, expect, it } from 'vitest'
import example from '../../data/speakers.example.json'
import data from '../acoustics/hand-calculations.json'
import { speedOfSound, splAtDistance } from '../acoustics/acoustics'
import { delaysAtListener } from './delays'
import type { SpeakerModel } from './library'
import type { Listener } from './listeners'
import type { PlacedSpeaker, SpeakerRole } from './speakers'
import { arrivals, cycleLengthMs, emitTimes, flashingAt, FLASH_MS, ringsAt, strengthOf } from './waves'

const models = example.speakers as SpeakerModel[]
const speakerAt = (label: string, role: SpeakerRole, x: number, y: number): PlacedSpeaker => ({
  id: label,
  label,
  role,
  modelId: 'example-12-two-way', // 97 dB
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
// Exercise 4 laid out in a room: main 20 m from the listener, delay speaker 5 m.
const listener: Listener = { id: 'l', label: 'L1', x: 10, y: 20, z: 0 }
const main = speakerAt('Main', 'main', 10, 0)
const unset = speakerAt('Delay', 'delay', 10, 15)
// The delay speaker with the delay this listener needs set on it.
const needed = delaysAtListener(listener, [main, unset], 20, 15).rows[0].delayMs
const delay = { ...unset, delayMs: needed }
const speakers = [main, delay]
const c = speedOfSound(20)

describe('emitTimes', () => {
  it('fires mains at 0 and delay speakers after the delay set on them', () => {
    const t = emitTimes(speakers, true)
    expect(t.get('Main')).toBe(0)
    expect(t.get('Delay')).toBeCloseTo(needed, 6)
  })

  it('fires everything at 0 when delays are off', () => {
    expect(emitTimes(speakers, false).get('Delay')).toBe(0)
  })

  it('ignores a delay setting on a main speaker', () => {
    expect(emitTimes([{ ...main, delayMs: 40 }], true).get('Main')).toBe(0)
  })
})

describe('ringsAt', () => {
  const emit = emitTimes(speakers, true)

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
    const list = arrivals(listener, speakers, models, emitTimes(speakers, true), c)
    expect(list.map((a) => a.speaker.id)).toEqual(['Main', 'Delay'])
    expect(list[1].arrivalMs - list[0].arrivalMs).toBeCloseTo(15, 6)
    // The delay speaker's clap arrives at the exercise 4 delay plus its own 5 m of travel.
    const ex4 = data.cases.find((k) => k.id === 'exercise-4')!.expected.delayMs as number
    expect(Math.abs(list[1].arrivalMs - (ex4 + (5 / c) * 1000))).toBeLessThanOrEqual(
      data.tolerance.ms,
    )
  })

  it('with delays off, the nearby delay speaker arrives first: the echo problem', () => {
    const list = arrivals(listener, speakers, models, emitTimes(speakers, false), c)
    expect(list[0].speaker.id).toBe('Delay')
  })
})

describe('flashingAt', () => {
  const emit = emitTimes(speakers, true)
  const first = arrivals(listener, speakers, models, emit, c)[0]

  it('lights a listener up as a clap reaches them, with that clap', () => {
    const flashes = flashingAt(first.arrivalMs + 1, [listener], speakers, models, emit, c)
    expect(flashes).toHaveLength(1)
    expect(flashes[0].arrival.speaker.label).toBe('Main')
  })

  it('is dark before the clap arrives and after the flash is over', () => {
    expect(flashingAt(first.arrivalMs - 1, [listener], speakers, models, emit, c)).toHaveLength(0)
    expect(flashingAt(first.arrivalMs + FLASH_MS, [listener], speakers, models, emit, c)).toHaveLength(0)
  })
})

describe('cycleLengthMs', () => {
  it('lasts until the last ring has crossed the whole room, corner to corner through the air', () => {
    const emit = new Map([['a', 0], ['b', 30]])
    // A 30 × 40 × 0 m room has a 50 m diagonal; with a ceiling the diagonal is longer.
    expect(cycleLengthMs({ widthM: 30, lengthM: 40, heightM: 0 }, emit, 343.42)).toBeCloseTo(
      30 + (50 / 343.42) * 1000,
      6,
    )
    expect(cycleLengthMs({ widthM: 30, lengthM: 40, heightM: 8 }, emit, 343.42)).toBeCloseTo(
      30 + (Math.hypot(30, 40, 8) / 343.42) * 1000,
      6,
    )
  })
})
