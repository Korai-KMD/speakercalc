import { describe, expect, it } from 'vitest'
import example from '../../data/speakers.example.json'
import type { SpeakerModel } from './library'
import {
  audibleSpeakers,
  changeModel,
  changeRole,
  createSpeaker,
  DEFAULT_DELAY_HEIGHT_M,
  DEFAULT_FOLDBACK_HEIGHT_M,
  DEFAULT_MAIN_HEIGHT_M,
  HUNG_BELOW_CEILING_M,
  keepInsideRoom,
  nextLabel,
  type PlacedSpeaker,
} from './speakers'

const [ex12, ex15, exC4] = example.speakers as SpeakerModel[]

const room = { widthM: 20, lengthM: 30, heightM: 8 }
const speaker = (label: string, x = 1, y = 1): PlacedSpeaker => ({
  id: label,
  label,
  role: 'main',
  modelId: ex12.id,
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

describe('nextLabel', () => {
  it('starts at M1, D1 and F1 in an empty room', () => {
    expect(nextLabel([], 'main')).toBe('M1')
    expect(nextLabel([], 'delay')).toBe('D1')
    expect(nextLabel([], 'foldback')).toBe('F1')
  })

  it('counts each role on its own', () => {
    const list = [speaker('M1'), speaker('M2'), { ...speaker('D1'), role: 'delay' as const }]
    expect(nextLabel(list, 'main')).toBe('M3')
    expect(nextLabel(list, 'delay')).toBe('D2')
  })

  it('is one more than the highest name, even after a delete', () => {
    expect(nextLabel([speaker('M1'), speaker('M3')], 'main')).toBe('M4')
  })
})

describe('changeRole', () => {
  it('gives the speaker the next free name for its new role', () => {
    const list = [speaker('M1'), speaker('M2'), { ...speaker('D1'), role: 'delay' as const }]
    expect(changeRole(list[1], 'delay', list)).toMatchObject({ role: 'delay', label: 'D2' })
  })

  it('keeps the name when the role does not change', () => {
    const m1 = speaker('M1')
    expect(changeRole(m1, 'main', [m1])).toBe(m1)
  })
})

describe('createSpeaker', () => {
  it('puts the first speaker in the middle of the room', () => {
    const s = createSpeaker([], 'delay', exC4, room, 'a')
    expect(s).toEqual({
      id: 'a',
      label: 'D1',
      role: 'delay',
      modelId: exC4.id,
      powerW: 60,
      delayMs: 0,
      linkedMainId: null,
      muted: false,
      mount: 'stand',
      performerDistanceM: 1.5,
      x: 10,
      y: 15,
      z: DEFAULT_DELAY_HEIGHT_M,
    })
  })

  it('hangs a hung speaker just under the ceiling, whatever its role', () => {
    const hung = createSpeaker([], 'delay', ex12, room, 'h', 'hung')
    expect(hung).toMatchObject({ mount: 'hung', z: room.heightM - HUNG_BELOW_CEILING_M })
  })

  it('puts a foldback wedge on the floor, on a stand even if asked to hang it', () => {
    const wedge = createSpeaker([], 'foldback', ex12, room, 'f', 'hung')
    expect(wedge).toMatchObject({ role: 'foldback', mount: 'stand', z: DEFAULT_FOLDBACK_HEIGHT_M })
  })

  it('hangs main speakers higher than delay speakers, never above the ceiling', () => {
    expect(createSpeaker([], 'main', ex12, room, 'a').z).toBe(DEFAULT_MAIN_HEIGHT_M)
    const low = { ...room, heightM: 2.5 }
    expect(createSpeaker([], 'main', ex12, low, 'a').z).toBe(2.5)
  })

  it('nudges the next speaker so they do not stack', () => {
    const second = createSpeaker([speaker('S1')], 'main', ex12, room, 'b')
    expect(second.x).toBe(11)
  })

  it('stays inside a very small room', () => {
    const tiny = { widthM: 1, lengthM: 1, heightM: 8 }
    const s = createSpeaker([speaker('S1'), speaker('S2')], 'main', ex12, tiny, 'c')
    expect(s.x).toBeLessThanOrEqual(1)
  })
})

describe('keepInsideRoom', () => {
  it('brings speakers down when the ceiling is lowered', () => {
    const high = { ...speaker('S1'), z: 6 }
    expect(keepInsideRoom([high], { ...room, heightM: 5 })[0].z).toBe(5)
  })

  it('moves speakers that are outside a smaller room onto its walls', () => {
    const moved = keepInsideRoom([speaker('S1', 18, 25)], { widthM: 10, lengthM: 20, heightM: 8 })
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
