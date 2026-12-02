import { describe, expect, it } from 'vitest'
import example from '../../data/speakers.example.json'
import type { SpeakerModel } from './library'
import {
  audibleSpeakers,
  changeModel,
  createSpeaker,
  keepInsideRoom,
  nextLabel,
  type PlacedSpeaker,
} from './speakers'

const [ex12, ex15, exC4] = example.speakers as SpeakerModel[]

const room = { widthM: 20, lengthM: 30 }
const speaker = (label: string, x = 1, y = 1): PlacedSpeaker => ({
  id: label,
  label,
  role: 'main',
  modelId: ex12.id,
  powerW: 100,
  delayMs: 0,
  linkedMainId: null,
  muted: false,
  x,
  y,
})

describe('nextLabel', () => {
  it('starts at S1 in an empty room', () => {
    expect(nextLabel([])).toBe('S1')
  })

  it('is one more than the highest label, even after a delete', () => {
    expect(nextLabel([speaker('S1'), speaker('S3')])).toBe('S4')
  })
})

describe('createSpeaker', () => {
  it('puts the first speaker in the middle of the room', () => {
    const s = createSpeaker([], 'delay', exC4, room, 'a')
    expect(s).toEqual({
      id: 'a',
      label: 'S1',
      role: 'delay',
      modelId: exC4.id,
      powerW: 60,
      delayMs: 0,
      linkedMainId: null,
      muted: false,
      x: 10,
      y: 15,
    })
  })

  it('nudges the next speaker so they do not stack', () => {
    const second = createSpeaker([speaker('S1')], 'main', ex12, room, 'b')
    expect(second.x).toBe(11)
  })

  it('stays inside a very small room', () => {
    const tiny = { widthM: 1, lengthM: 1 }
    const s = createSpeaker([speaker('S1'), speaker('S2')], 'main', ex12, tiny, 'c')
    expect(s.x).toBeLessThanOrEqual(1)
  })
})

describe('keepInsideRoom', () => {
  it('moves speakers that are outside a smaller room onto its walls', () => {
    const moved = keepInsideRoom([speaker('S1', 18, 25)], { widthM: 10, lengthM: 20 })
    expect(moved[0]).toMatchObject({ x: 10, y: 20 })
  })

  it('leaves speakers that are already inside unchanged', () => {
    const s = speaker('S1', 5, 5)
    expect(keepInsideRoom([s], room)[0]).toBe(s)
  })
})

describe('changeModel', () => {
  it('keeps the power when the new model can take it', () => {
    expect(changeModel(speaker('S1'), ex15)).toMatchObject({ modelId: ex15.id, powerW: 100 })
  })

  it('lowers the power to the new model\'s maximum', () => {
    expect(changeModel(speaker('S1'), exC4)).toMatchObject({ modelId: exC4.id, powerW: 60 })
  })
})

describe('audibleSpeakers', () => {
  it('leaves out muted speakers and keeps the rest in order', () => {
    const a = speaker('S1')
    const b = { ...speaker('S2'), muted: true }
    const c = speaker('S3')
    expect(audibleSpeakers([a, b, c])).toEqual([a, c])
  })

  it('new speakers start unmuted', () => {
    expect(createSpeaker([], 'main', ex12, room, 'id').muted).toBe(false)
  })
})
