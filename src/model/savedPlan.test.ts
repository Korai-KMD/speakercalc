import { describe, expect, it } from 'vitest'
import example from '../../data/speakers.example.json'
import { parseLibrary, type SpeakerModel } from './library'
import { clearPlaced, placedCount, type Plan } from './plan'
import { planFromText, planToText } from './savedPlan'
import { createSeatBlock } from './seats'

const library = parseLibrary(example)
if (!library.ok) throw new Error('example library is invalid')
const models: SpeakerModel[] = library.models
const room = { widthM: 20, lengthM: 30, heightM: 8 }

const plan: Plan = {
  room,
  temperatureC: 22,
  offsetMs: 15,
  targetDb: 95,
  headroomDb: 6,
  mapEarHeightM: 1.2,
  speakers: [
    {
      id: 's1',
      label: 'M1',
      role: 'main',
      modelId: models[0].id,
      powerW: 100,
      delayMs: 0,
      linkedMainId: null,
      muted: false,
      mount: 'hung',
      performerDistanceM: 1.5,
      x: 4,
      y: 2,
      z: 7.5,
    },
  ],
  listeners: [{ id: 'p1', label: 'P1', x: 10, y: 20, z: 1.2 }],
  objects: [{ id: 'o1', label: 'Stage', x: 10, y: 2, widthM: 8, lengthM: 4, heightM: 1 }],
  seats: [createSeatBlock([], room, 'b1')],
}
const when = new Date('2026-12-03T04:15:00Z')

/** Saved text with one part of the plan changed. */
function damaged(change: (saved: { plan: Record<string, unknown> }) => void): string {
  const saved = JSON.parse(planToText(plan, models, when))
  change(saved)
  return JSON.stringify(saved)
}

describe('saving and reading back a plan', () => {
  it('gives back exactly the same plan, models and save time', () => {
    const result = planFromText(planToText(plan, models, when))
    expect(result).toEqual({ ok: true, plan, models, savedAt: when })
  })

  it('rejects text that is not a saved plan', () => {
    expect(planFromText('not json').ok).toBe(false)
    expect(planFromText('{"version": 99}').ok).toBe(false)
  })

  it('lists every problem, naming the item and field, and loads nothing', () => {
    const result = planFromText(
      damaged((s) => {
        const speakers = s.plan.speakers as Record<string, unknown>[]
        speakers[0].powerW = -5
        delete speakers[0].mount
        ;(s.plan.listeners as Record<string, unknown>[])[0].x = 'left'
      }),
    )
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.problems).toEqual([
      'Speaker M1: "powerW" must be a number above 0.',
      'Speaker M1: "mount" is missing.',
      'Person P1: "x" must be a number.',
    ])
  })

  it('rejects a speaker whose model was not saved', () => {
    const result = planFromText(damaged((s) => ((s.plan.speakers as Record<string, unknown>[])[0].modelId = 'gone')))
    expect(result.ok).toBe(false)
  })

  it('rejects a seat block with half a row', () => {
    const result = planFromText(damaged((s) => ((s.plan.seats as Record<string, unknown>[])[0].rows = 2.5)))
    expect(result.ok).toBe(false)
  })
})

describe('values the app never allows', () => {
  const problemsOf = (text: string) => {
    const result = planFromText(text)
    return result.ok ? [] : result.problems
  }

  it('rejects a seat block bigger than the seat boxes allow, instead of freezing', () => {
    const text = damaged((s) => {
      const block = (s.plan.seats as Record<string, unknown>[])[0]
      block.rows = 100000
      block.seatsPerRow = 100000
    })
    expect(problemsOf(text)).toHaveLength(2)
  })

  it('rejects things outside the room or above the ceiling', () => {
    const text = damaged((s) => {
      ;(s.plan.speakers as Record<string, unknown>[])[0].x = 50
      ;(s.plan.listeners as Record<string, unknown>[])[0].z = 9
    })
    expect(problemsOf(text)).toEqual(['Speaker M1: is outside the room.', 'Person P1: is above the ceiling.'])
  })

  it("rejects more power than the speaker's model is rated for", () => {
    const text = damaged((s) => {
      ;(s.plan.speakers as Record<string, unknown>[])[0].powerW = models[0].powerContinuousW + 1
    })
    expect(problemsOf(text)).toHaveLength(1)
  })

  it('rejects two items with the same id', () => {
    const text = damaged((s) => {
      ;(s.plan.listeners as Record<string, unknown>[])[0].id = 's1'
    })
    expect(problemsOf(text)).toEqual(['Two items share the id "s1".'])
  })
})

describe('clearPlaced', () => {
  it('removes everything placed and keeps the room and settings', () => {
    const cleared = clearPlaced(plan)
    expect(placedCount(plan)).toBe(4)
    expect(placedCount(cleared)).toBe(0)
    expect(cleared.room).toBe(plan.room)
    expect(cleared.temperatureC).toBe(plan.temperatureC)
  })
})
