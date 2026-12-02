import { describe, expect, it } from 'vitest'
import example from '../../data/speakers.example.json'
import { mergeLibrary, parseLibrary, parseLibraryText, type SpeakerModel } from './library'

const good = example.speakers[0]

function errorsFor(json: unknown): string[] {
  const result = parseLibrary(json)
  if (result.ok) throw new Error('expected the file to be rejected')
  return result.errors
}

describe('parseLibrary', () => {
  it('accepts data/speakers.example.json', () => {
    const result = parseLibrary(example)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.models).toHaveLength(3)
  })

  it('rejects a sensitivity of 900 dB and says which speaker and field', () => {
    const errors = errorsFor({ speakers: [{ ...good, sensitivityDb: 900 }] })
    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain('example-12-two-way')
    expect(errors[0]).toContain('sensitivityDb')
    expect(errors[0]).toContain('900')
  })

  it('rejects a missing field', () => {
    const { maxSplDb: _, ...noMax } = good
    expect(errorsFor({ speakers: [noMax] })[0]).toContain('"maxSplDb" is missing')
  })

  it('rejects a number written as text', () => {
    expect(errorsFor({ speakers: [{ ...good, powerContinuousW: '300' }] })[0]).toContain(
      'must be a number',
    )
  })

  it('lists every problem, not just the first', () => {
    const errors = errorsFor({
      speakers: [
        { ...good, sensitivityDb: 900, impedanceOhms: 0 },
        { ...good, id: 'second', powerContinuousW: -5 },
      ],
    })
    expect(errors).toHaveLength(3)
  })

  it('rejects the whole file if one speaker is bad', () => {
    const result = parseLibrary({ speakers: [good, { ...good, id: 'bad', maxSplDb: 999 }] })
    expect(result.ok).toBe(false)
  })

  it('rejects duplicate ids', () => {
    expect(errorsFor({ speakers: [good, good] }).join(' ')).toContain('more than once')
  })

  it('rejects a file without a speakers list, or with an empty one', () => {
    expect(errorsFor([good])[0]).toContain('"speakers" list')
    expect(errorsFor({ speakers: [] })[0]).toContain('empty')
  })
})

describe('parseLibraryText', () => {
  it('turns broken JSON into an error instead of a crash', () => {
    const result = parseLibraryText('{ "speakers": [')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.errors[0]).toContain('not valid JSON')
  })
})

describe('mergeLibrary', () => {
  it('replaces a model with the same id and keeps the others', () => {
    const current = example.speakers as SpeakerModel[]
    const updated = { ...current[0], sensitivityDb: 98 }
    const merged = mergeLibrary(current, [updated])
    expect(merged).toHaveLength(3)
    expect(merged.find((m) => m.id === updated.id)?.sensitivityDb).toBe(98)
  })
})
