import { describe, expect, it } from 'vitest'
import data from '../acoustics/hand-calculations.json'
import example from '../../data/speakers.example.json'
import type { SpeakerModel } from './library'
import type { Listener } from './listeners'
import { buildWorkedSheet } from './sheet'
import type { PlacedSpeaker, SpeakerRole } from './speakers'

const models = example.speakers as SpeakerModel[]
const speakerAt = (label: string, role: SpeakerRole, x: number, y: number): PlacedSpeaker => ({
  id: label,
  label,
  role,
  modelId: 'example-12-two-way', // 97 dB sensitivity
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

function expected(id: string, key: string): number {
  const c = data.cases.find((k) => k.id === id)
  const v = (c?.expected as Record<string, unknown> | undefined)?.[key]
  if (typeof v !== 'number') throw new Error(`No number for ${id}.${key}`)
  return v
}

describe('buildWorkedSheet', () => {
  it('writes out exercise 1 with the working and the hand-calculated answer', () => {
    const sheet = buildWorkedSheet({
      speakers: [speakerAt('S1', 'main', 10, 12)], // 8 m from the listener
      listeners: [listener],
      models,
      temperatureC: 20,
      offsetMs: 15,
      targetDb: 95,
      headroomDb: 6,
    })
    const level = sheet.listeners[0].levels[0]
    expect(level.steps.join('\n')).toContain('97 + 10 × log10(100) − 20 × log10(8.00)')
    expect(level.steps.join('\n')).toContain('97 + 20.00 − 18.06')
    expect(level.answer).toBe(`${expected('exercise-1', 'splDb').toFixed(1)} dB`)
  })

  it('shows the speed of sound working, matching the hand calculation at 20 °C', () => {
    const sheet = buildWorkedSheet({
      speakers: [],
      listeners: [],
      models,
      temperatureC: 20,
      offsetMs: 15,
      targetDb: 95,
      headroomDb: 6,
    })
    expect(sheet.speed.steps[0]).toBe('c = 331.3 + 0.606 × 20 = 343.42 m/s')
    expect(sheet.speed.answer).toBe(`${expected('speed-of-sound-20c', 'metresPerSecond').toFixed(1)} m/s`)
  })

  it('writes out exercise 4 with the working and the hand-calculated answer', () => {
    const sheet = buildWorkedSheet({
      speakers: [speakerAt('Main', 'main', 10, 0), speakerAt('D1', 'delay', 10, 15)],
      listeners: [listener],
      models,
      temperatureC: 20,
      offsetMs: 15,
      targetDb: 95,
      headroomDb: 6,
    })
    const delay = sheet.listeners[0].delays[0]
    expect(delay.steps.join('\n')).toContain('(20.00 − 5.00) ÷ 343.42 × 1000 + 15')
    expect(delay.answer).toBe(`${expected('exercise-4', 'delayMs').toFixed(1)} ms`)
  })

  it('combines every speaker for the total', () => {
    const sheet = buildWorkedSheet({
      speakers: [speakerAt('S1', 'main', 10, 12), speakerAt('S2', 'main', 10, 28)],
      listeners: [listener],
      models,
      temperatureC: 20,
      offsetMs: 15,
      targetDb: 95,
      headroomDb: 6,
    })
    const total = sheet.listeners[0].total
    expect(total?.steps[0]).toContain('10^(98.94/10) + 10^(98.94/10)')
    expect(total?.answer).toBe('101.9 dB')
  })

  it('explains, rather than crashes, when a listener stands on a speaker', () => {
    const sheet = buildWorkedSheet({
      speakers: [speakerAt('S1', 'main', 10, 20)],
      listeners: [listener],
      models,
      temperatureC: 20,
      offsetMs: 15,
      targetDb: 95,
      headroomDb: 6,
    })
    expect(sheet.listeners[0].levels[0].warning).toContain('0 m')
    expect(sheet.listeners[0].total).toBeNull()
    expect(sheet.listeners[0].notes.join(' ')).toContain('S1')
  })

  it('warns when a delay speaker is further away than the main', () => {
    const sheet = buildWorkedSheet({
      speakers: [speakerAt('Main', 'main', 10, 15), speakerAt('D1', 'delay', 10, 0)],
      listeners: [listener],
      models,
      temperatureC: 20,
      offsetMs: 15,
      targetDb: 95,
      headroomDb: 6,
    })
    const delay = sheet.listeners[0].delays[0]
    expect(delay.answer).toBe('0.0 ms')
    expect(delay.warning).toContain('further')
  })

  it('writes out the amplifier power with its working', () => {
    const sheet = buildWorkedSheet({
      speakers: [speakerAt('S1', 'main', 10, 12)], // 8 m from the listener, 97 dB model
      listeners: [listener],
      models,
      temperatureC: 20,
      offsetMs: 15,
      targetDb: 95,
      headroomDb: 6,
    })
    const p = sheet.power[0]
    expect(p.steps.join('\n')).toContain('10^((95 + 6 − 97 + 18.06) ÷ 10)')
    // 10^2.206 = 160.7 W, more than the 100 W it is set to.
    expect(p.answer).toBe('161 W needed. Set to 100 W: too low. Rated 300 W.')
  })

  it('checks the delay set on each delay speaker and warns when it is wrong', () => {
    const sheet = buildWorkedSheet({
      speakers: [speakerAt('Main', 'main', 10, 0), speakerAt('D1', 'delay', 10, 15)], // set to 0 ms
      listeners: [listener],
      models,
      temperatureC: 20,
      offsetMs: 15,
      targetDb: 95,
      headroomDb: 6,
    })
    const delay = sheet.listeners[0].delays[0]
    expect(delay.steps.join('\n')).toContain('Set on D1: 0.0 ms')
    expect(delay.warning).toContain('needs 58.7 ms')
  })
})

describe('muted speakers on the worked sheet', () => {
  it('gives the same workings as if the muted speaker were not there', () => {
    const input = {
      listeners: [listener],
      models,
      temperatureC: 20,
      offsetMs: 15,
      targetDb: 95,
      headroomDb: 6,
    }
    const main = speakerAt('S1', 'main', 10, 12)
    const delay = speakerAt('S2', 'delay', 10, 16)
    const muted = buildWorkedSheet({
      ...input,
      speakers: [main, { ...speakerAt('S3', 'main', 4, 18), muted: true }, { ...delay, muted: true }],
    })
    const without = buildWorkedSheet({ ...input, speakers: [main] })
    expect(muted).toEqual(without)
  })
})

describe('seats on the worked sheet', () => {
  it('writes out the quietest and loudest seat of each block, the same way as a person', () => {
    const block = {
      id: 'b',
      label: 'Seats 1',
      x: 10,
      y: 10,
      rows: 3,
      seatsPerRow: 4,
      seatSpacingM: 0.5,
      rowSpacingM: 1,
    }
    const sheet = buildWorkedSheet({
      speakers: [speakerAt('S1', 'main', 10, 0)],
      listeners: [],
      models,
      temperatureC: 20,
      offsetMs: 15,
      targetDb: 95,
      headroomDb: 6,
      seatBlocks: [block],
    })
    const [seats] = sheet.seats
    expect(seats.seatCount).toBe(12)
    expect(seats.loudest?.label).toMatch(/^Row A/)
    expect(seats.quietest?.label).toMatch(/^Row C/)
    expect(seats.loudest?.levels[0].steps[0]).toContain('distance = √(')
    expect(seats.loudest?.total?.answer).toMatch(/dB$/)
  })
})

describe('foldback on the worked sheet', () => {
  it('works out the performer level, and leaves foldback out of the audience workings', () => {
    const input = {
      listeners: [listener],
      models,
      temperatureC: 20,
      offsetMs: 15,
      targetDb: 95,
      headroomDb: 6,
    }
    const main = speakerAt('S1', 'main', 10, 12)
    const wedge = { ...speakerAt('S2', 'foldback', 10, 3), performerDistanceM: 8 }
    const withWedge = buildWorkedSheet({ ...input, speakers: [main, wedge] })
    const mainOnly = buildWorkedSheet({ ...input, speakers: [main] })
    expect(withWedge.listeners).toEqual(mainOnly.listeners)
    expect(withWedge.power).toEqual(mainOnly.power)
    expect(withWedge.foldback).toHaveLength(1)
    // 8 m, 100 W, 97 dB: the same numbers as exercise 1.
    expect(withWedge.foldback[0].answer).toBe(`${expected('exercise-1', 'splDb').toFixed(1)} dB`)
  })
})
