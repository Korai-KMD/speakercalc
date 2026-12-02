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
  x,
  y,
})
const listener: Listener = { id: 'l', label: 'L1', x: 10, y: 20 }

function suggest(speakers: PlacedSpeaker[]) {
  return suggestionFromRoom(
    levelsAtListener(listener, speakers, models),
    delaysAtListener(listener, speakers, 20, 15),
    'L1',
  )
}

describe('suggestionFromRoom', () => {
  it('uses the room delay and the level difference between the two speakers', () => {
    // Exercise 4 layout: main 20 m away, delay speaker 5 m away, same model and power.
    const s = suggest([speakerAt('S1', 'main', 10, 0), speakerAt('S2', 'delay', 10, 15)])
    expect(s?.delayMs).toBeCloseTo(58.68, 1)
    // 20·log10(20/5) = 12.04 dB louder, capped at the slider's +10 dB.
    expect(s?.levelDiffDb).toBe(10)
    expect(s?.description).toBe('S2 against S1, heard at L1')
  })

  it('is null without a main and a usable delay speaker', () => {
    expect(suggest([speakerAt('S1', 'main', 10, 0)])).toBeNull()
    expect(suggest([speakerAt('S1', 'main', 10, 15), speakerAt('S2', 'delay', 10, 0)])).toBeNull()
  })
})
