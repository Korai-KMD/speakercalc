/**
 * The speaker library: speaker models from a JSON file, in the format of
 * data/speakers.example.json. Pure functions only.
 *
 * A bad file is rejected as a whole, with every problem listed (CLAUDE.md).
 */

export interface SpeakerModel {
  id: string
  manufacturer: string
  model: string
  description: string
  sensitivityDb: number
  powerContinuousW: number
  maxSplDb: number
  impedanceOhms: number
  coverageHorizontalDeg: number
  coverageVerticalDeg: number
}

export type LibraryResult =
  | { ok: true; models: SpeakerModel[] }
  | { ok: false; errors: string[] }

const TEXT_FIELDS = ['id', 'manufacturer', 'model', 'description'] as const

/** Sane ranges from CLAUDE.md. Anything outside is treated as a typo. */
const NUMBER_FIELDS = {
  sensitivityDb: { min: 70, max: 120, unit: 'dB' },
  powerContinuousW: { min: 1, max: 20000, unit: 'W' },
  maxSplDb: { min: 80, max: 160, unit: 'dB' },
  impedanceOhms: { min: 2, max: 32, unit: 'Ω' },
  coverageHorizontalDeg: { min: 1, max: 360, unit: '°' },
  coverageVerticalDeg: { min: 1, max: 360, unit: '°' },
} as const

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** Check a parsed JSON value. Returns the models, or every problem found. */
export function parseLibrary(json: unknown): LibraryResult {
  if (!isObject(json) || !Array.isArray(json.speakers)) {
    return { ok: false, errors: ['The file must contain an object with a "speakers" list.'] }
  }
  if (json.speakers.length === 0) {
    return { ok: false, errors: ['The "speakers" list is empty.'] }
  }

  const errors: string[] = []
  const models: SpeakerModel[] = []
  const seenIds = new Set<string>()

  json.speakers.forEach((raw: unknown, index: number) => {
    const where = `Speaker ${index + 1}`
    if (!isObject(raw)) {
      errors.push(`${where}: is not an object.`)
      return
    }
    const name = typeof raw.id === 'string' && raw.id.trim() !== '' ? `${where} ("${raw.id}")` : where
    const before = errors.length

    for (const field of TEXT_FIELDS) {
      const v = raw[field]
      if (v === undefined) errors.push(`${name}: "${field}" is missing.`)
      else if (typeof v !== 'string') errors.push(`${name}: "${field}" must be text.`)
      else if (field !== 'description' && v.trim() === '') errors.push(`${name}: "${field}" is empty.`)
    }

    for (const [field, range] of Object.entries(NUMBER_FIELDS)) {
      const v = raw[field]
      if (v === undefined) errors.push(`${name}: "${field}" is missing.`)
      else if (typeof v !== 'number' || !Number.isFinite(v)) errors.push(`${name}: "${field}" must be a number.`)
      else if (v < range.min || v > range.max) {
        errors.push(
          `${name}: "${field}" is ${v} ${range.unit}, expected ${range.min} to ${range.max} ${range.unit}.`,
        )
      }
    }

    if (typeof raw.id === 'string') {
      if (seenIds.has(raw.id)) errors.push(`${name}: the id "${raw.id}" is used more than once.`)
      seenIds.add(raw.id)
    }

    if (errors.length === before) models.push(raw as unknown as SpeakerModel)
  })

  return errors.length > 0 ? { ok: false, errors } : { ok: true, models }
}

/** Parse the text of a file. Never throws: broken JSON becomes an error. */
export function parseLibraryText(text: string): LibraryResult {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch (e) {
    return { ok: false, errors: [`The file is not valid JSON: ${(e as Error).message}`] }
  }
  return parseLibrary(json)
}

/**
 * Add imported models to the library. A model with the same id replaces the
 * old one, so speakers already in the room keep a model.
 */
export function mergeLibrary(
  current: readonly SpeakerModel[],
  imported: readonly SpeakerModel[],
): SpeakerModel[] {
  const byId = new Map(current.map((m) => [m.id, m]))
  for (const m of imported) byId.set(m.id, m)
  return [...byId.values()]
}
