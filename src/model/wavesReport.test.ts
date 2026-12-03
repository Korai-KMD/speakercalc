import { describe, expect, it } from 'vitest'
import example from '../../data/speakers.example.json'
import { speedOfSound } from '../acoustics/acoustics'
import { delaysAtListener } from './delays'
import type { SpeakerModel } from './library'
import { levelsAtListener, type Listener } from './listeners'
import type { PlacedSpeaker, SpeakerRole } from './speakers'
import { arrivals, emitTimes } from './waves'
import { reachedBy, wavesReport, worstTiming } from './wavesReport'

const models = example.speakers as SpeakerModel[]
const T = 20
const OFFSET = 15
const speed = speedOfSound(T)

const speakerAt = (label: string, role: SpeakerRole, x: number, y: number, delayMs = 0): PlacedSpeaker => ({
  id: label,
  label,
  role,
  modelId: models[0].id,
  powerW: 100,
  delayMs,
  linkedMainId: null,
  muted: false,
  mount: 'stand',
  performerDistanceM: 1.5,
  x,
  y,
  z: 1.2,
})
const person = (label: string, x: number, y: number): Listener => ({ id: label, label, x, y, z: 1.2 })

/** A delay speaker the same distance from the person as the main, so the gap equals its setting. */
function sameDistance(settingMs: number) {
  return [speakerAt('M1', 'main', 10, 0), speakerAt('D1', 'delay', 10, 40, settingMs)]
}

describe('worstTiming', () => {
  const p = person('P1', 10, 20)
  const timing = (speakers: PlacedSpeaker[]) => worstTiming(delaysAtListener(p, speakers, T, OFFSET))

  it('is ok inside the precedence window, echo past it', () => {
    expect(timing(sameDistance(10))).toBe('ok')
    expect(timing(sameDistance(100))).toBe('echo')
  })

  it('is early when a delay speaker arrives before the stage', () => {
    expect(timing([speakerAt('M1', 'main', 10, 0), speakerAt('D1', 'delay', 10, 15)])).toBe('early')
  })

  it('is ok with no delay speakers and null with no main', () => {
    expect(timing([speakerAt('M1', 'main', 10, 0)])).toBe('ok')
    expect(timing([speakerAt('D1', 'delay', 10, 15)])).toBeNull()
  })
})

describe('wavesReport', () => {
  const speakers = [speakerAt('M1', 'main', 10, 0), speakerAt('D1', 'delay', 10, 15)]
  const people = [person('P1', 10, 5), person('P2', 10, 25), person('P3', 3, 28)]
  const emit = emitTimes(speakers, true)
  const report = wavesReport(people, speakers, models, emit, speed, T, OFFSET)

  it('uses the same level and first arrival as the rest of the app', () => {
    for (const r of report.people) {
      expect(r.levelDb).toBe(levelsAtListener(r.listener, speakers, models).totalDb)
      expect(r.first).toEqual(arrivals(r.listener, speakers, models, emit, speed)[0])
    }
  })

  it('finds the loudest and quietest person', () => {
    const levels = report.people.map((r) => r.levelDb as number)
    expect(report.loudest?.levelDb).toBe(Math.max(...levels))
    expect(report.quietest?.levelDb).toBe(Math.min(...levels))
  })

  it('groups everyone by timing', () => {
    const total = report.byTiming.ok.length + report.byTiming.early.length + report.byTiming.echo.length
    expect(total).toBe(people.length)
  })

  it('counts who the sound has reached so far', () => {
    const firsts = report.people.map((r) => r.first?.arrivalMs as number)
    expect(reachedBy(report, 0)).toBe(0)
    expect(reachedBy(report, Math.min(...firsts))).toBe(1)
    expect(reachedBy(report, Math.max(...firsts))).toBe(people.length)
  })

  it('has no loudest or quietest with no speakers', () => {
    const empty = wavesReport(people, [], models, new Map(), speed, T, OFFSET)
    expect(empty.loudest).toBeNull()
    expect(empty.people.every((r) => r.first === null && r.timing === null)).toBe(true)
  })
})
