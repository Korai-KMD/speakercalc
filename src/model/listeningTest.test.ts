import { describe, expect, it } from 'vitest'
import example from '../../data/speakers.example.json'
import { delaysAtListener } from './delays'
import type { SpeakerModel } from './library'
import { levelsAtListener, type Listener } from './listeners'
import { suggestionFromRoom } from './listeningTest'
import type { PlacedSpeaker, SpeakerRole } from './speakers'

const models = example.speakers as SpeakerModel[]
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

function suggest(speakers: PlacedSpeaker[]) {
  return suggestionFromRoom(
    levelsAtListener(listener, speakers, models),
    delaysAtListener(listener, speakers, 20, 15),
    'L1',
  )
}

describe('suggestionFromRoom', () => {
  it('plays the arrival gap the listener hears, not the delay setting itself', () => {
    // Exercise 4 layout: main 20 m away, delay speaker 5 m away, same model and power.
    const main = speakerAt('S1', 'main', 10, 0)
    const unset = speakerAt('S2', 'delay', 10, 15)
    const needed = delaysAtListener(listener, [main, unset], 20, 15).rows[0].delayMs
    const s = suggest([main, { ...unset, delayMs: needed }])
    // Set to 58.7 ms, it arrives the 15 ms offset after the stage sound.
    expect(s?.delayMs).toBeCloseTo(15, 6)
    // 20·log10(20/5) = 12.04 dB louder, capped at the slider's +10 dB.
    expect(s?.levelDiffDb).toBe(10)
    expect(s?.description).toContain('S2 against S1, heard at L1')
  })

  it('plays 0 ms when the delay speaker has no delay set and arrives first', () => {
    const s = suggest([speakerAt('S1', 'main', 10, 0), speakerAt('S2', 'delay', 10, 15)])
    expect(s?.delayMs).toBe(0)
    expect(s?.description).toContain('arrives first')
  })

  it('is null without a main and a usable delay speaker', () => {
    expect(suggest([speakerAt('S1', 'main', 10, 0)])).toBeNull()
    expect(suggest([speakerAt('S1', 'main', 10, 15), speakerAt('S2', 'delay', 10, 0)])).toBeNull()
  })
})
