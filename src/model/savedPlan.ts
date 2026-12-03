/**
 * Saving the plan in the browser (Cmd/Ctrl+S) and reading it back when the
 * app opens. The saved text is checked in full before it is used: if
 * anything is missing, the wrong type or impossible, the whole save is
 * rejected with every problem listed, and nothing loads halfway.
 * Pure functions only; the browser storage itself is used in App.
 */
import { parseLibrary, type SpeakerModel } from './library'
import { MAX_CEILING_M, MAX_ROOM_M, MIN_CEILING_M, MIN_ROOM_M, type Plan } from './plan'
import { MAX_ROWS, MAX_SEATS_PER_ROW } from './seats'

/** The browser storage key the plan is saved under. */
export const SAVE_KEY = 'speaker-planner.saved-plan'
/** Changes if the saved format ever changes, so an old save is never misread. */
export const SAVE_VERSION = 1

export type ReadResult =
  | { ok: true; plan: Plan; models: SpeakerModel[]; savedAt: Date }
  | { ok: false; problems: string[] }

/** The plan and the speaker models it uses, as text to save. */
export function planToText(plan: Plan, models: readonly SpeakerModel[], savedAt: Date): string {
  return JSON.stringify({ version: SAVE_VERSION, savedAt: savedAt.toISOString(), plan, models: { speakers: models } })
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Collects problems while checking one item's fields. */
class Checker {
  problems: string[] = []
  check(where: string, item: unknown, fields: Record<string, (v: unknown) => boolean>, wanted: Record<string, string>) {
    if (!isObj(item)) {
      this.problems.push(`${where}: is not an object.`)
      return
    }
    for (const [field, ok] of Object.entries(fields)) {
      if (!(field in item)) this.problems.push(`${where}: "${field}" is missing.`)
      else if (!ok(item[field])) this.problems.push(`${where}: "${field}" must be ${wanted[field]}.`)
    }
  }
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const positive = (v: unknown) => num(v) && v > 0
const notNegative = (v: unknown) => num(v) && v >= 0
const whole = (v: unknown) => num(v) && Number.isInteger(v) && v >= 1
const text = (v: unknown) => typeof v === 'string'
const oneOf = (...options: string[]) => (v: unknown) => typeof v === 'string' && options.includes(v)

const NUMBER = 'a number'
const POSITIVE = 'a number above 0'

/** Read saved text back. Every problem is listed; nothing is returned unless all of it is right. */
export function planFromText(saved: string): ReadResult {
  let json: unknown
  try {
    json = JSON.parse(saved)
  } catch {
    return { ok: false, problems: ['The saved plan is not readable.'] }
  }
  if (!isObj(json)) return { ok: false, problems: ['The saved plan is not readable.'] }
  if (json.version !== SAVE_VERSION) return { ok: false, problems: ['The saved plan is from a different version.'] }
  const savedAt = new Date(typeof json.savedAt === 'string' ? json.savedAt : NaN)
  const c = new Checker()
  if (Number.isNaN(savedAt.getTime())) c.problems.push('The save time is missing.')

  const library = parseLibrary(json.models)
  const models = library.ok ? library.models : []
  if (!library.ok) c.problems.push(...library.errors.map((e) => `Speaker models: ${e}`))

  const p = json.plan
  if (!isObj(p)) return { ok: false, problems: [...c.problems, 'The plan is missing.'] }
  c.check('Room', p.room, { widthM: positive, lengthM: positive, heightM: positive }, {
    widthM: POSITIVE,
    lengthM: POSITIVE,
    heightM: POSITIVE,
  })
  c.check(
    'Settings',
    p,
    { temperatureC: num, offsetMs: notNegative, targetDb: num, headroomDb: notNegative, mapEarHeightM: notNegative },
    { temperatureC: NUMBER, offsetMs: 'a number, 0 or more', targetDb: NUMBER, headroomDb: 'a number, 0 or more', mapEarHeightM: 'a number, 0 or more' },
  )

  const list = (name: string): unknown[] => {
    if (Array.isArray(p[name])) return p[name] as unknown[]
    c.problems.push(`"${name}" must be a list.`)
    return []
  }
  const label = (item: unknown, i: number, kind: string) =>
    isObj(item) && typeof item.label === 'string' && item.label ? `${kind} ${item.label}` : `${kind} ${i + 1}`
  const position = { x: num, y: num }
  const positionText = { x: NUMBER, y: NUMBER }

  const modelIds = new Set(models.map((m) => m.id))
  list('speakers').forEach((s, i) => {
    const where = label(s, i, 'Speaker')
    c.check(
      where,
      s,
      {
        id: text,
        label: text,
        role: oneOf('main', 'delay', 'foldback'),
        modelId: text,
        powerW: positive,
        delayMs: notNegative,
        linkedMainId: (v) => v === null || typeof v === 'string',
        muted: (v) => typeof v === 'boolean',
        mount: oneOf('stand', 'hung'),
        performerDistanceM: positive,
        ...position,
        z: notNegative,
      },
      {
        id: 'text',
        label: 'text',
        role: '"main", "delay" or "foldback"',
        modelId: 'text',
        powerW: POSITIVE,
        delayMs: 'a number, 0 or more',
        linkedMainId: 'text or empty',
        muted: 'true or false',
        mount: '"stand" or "hung"',
        performerDistanceM: POSITIVE,
        ...positionText,
        z: 'a number, 0 or more',
      },
    )
    if (isObj(s) && typeof s.modelId === 'string' && library.ok && !modelIds.has(s.modelId)) {
      c.problems.push(`${where}: its model "${s.modelId}" is not in the saved models.`)
    }
  })
  list('listeners').forEach((l, i) =>
    c.check(label(l, i, 'Person'), l, { id: text, label: text, ...position, z: notNegative }, {
      id: 'text',
      label: 'text',
      ...positionText,
      z: 'a number, 0 or more',
    }),
  )
  list('objects').forEach((o, i) =>
    c.check(
      label(o, i, 'Object'),
      o,
      { id: text, label: text, ...position, widthM: positive, lengthM: positive, heightM: positive },
      { id: 'text', label: 'text', ...positionText, widthM: POSITIVE, lengthM: POSITIVE, heightM: POSITIVE },
    ),
  )
  list('seats').forEach((b, i) =>
    c.check(
      label(b, i, 'Seat block'),
      b,
      { id: text, label: text, ...position, rows: whole, seatsPerRow: whole, seatSpacingM: positive, rowSpacingM: positive },
      {
        id: 'text',
        label: 'text',
        ...positionText,
        rows: 'a whole number, 1 or more',
        seatsPerRow: 'a whole number, 1 or more',
        seatSpacingM: POSITIVE,
        rowSpacingM: POSITIVE,
      },
    ),
  )

  if (c.problems.length > 0) return { ok: false, problems: c.problems }
  // Every field has the right type. Now check the values are possible in this room.
  const plan = p as unknown as Plan
  const range = rangeProblems(plan, models)
  if (range.length > 0) return { ok: false, problems: range }
  return { ok: true, plan, models, savedAt }
}

/**
 * Values the app itself never allows: a room bigger or smaller than the
 * Room boxes allow, things outside the walls or above the ceiling, more power
 * than a speaker's model is rated for, more rows or seats than the seat boxes
 * allow, or two items with the same id.
 */
function rangeProblems(plan: Plan, models: readonly SpeakerModel[]): string[] {
  const problems: string[] = []
  const { widthM, lengthM, heightM } = plan.room
  const between = (v: number, lo: number, hi: number) => v >= lo && v <= hi
  if (!between(widthM, MIN_ROOM_M, MAX_ROOM_M) || !between(lengthM, MIN_ROOM_M, MAX_ROOM_M)) {
    problems.push(`Room: width and length must be ${MIN_ROOM_M}–${MAX_ROOM_M} m.`)
  }
  if (!between(heightM, MIN_CEILING_M, MAX_CEILING_M)) {
    problems.push(`Room: the ceiling must be ${MIN_CEILING_M}–${MAX_CEILING_M} m.`)
  }
  if (plan.mapEarHeightM > heightM) problems.push('Settings: the level map height is above the ceiling.')

  const inside = (where: string, item: { x: number; y: number }) => {
    if (!between(item.x, 0, widthM) || !between(item.y, 0, lengthM)) problems.push(`${where}: is outside the room.`)
  }
  const belowCeiling = (where: string, z: number) => {
    if (z > heightM) problems.push(`${where}: is above the ceiling.`)
  }
  for (const s of plan.speakers) {
    const where = `Speaker ${s.label || s.id}`
    inside(where, s)
    belowCeiling(where, s.z)
    const model = models.find((m) => m.id === s.modelId)
    if (model && s.powerW > model.powerContinuousW) {
      problems.push(`${where}: ${s.powerW} W is more than its model's ${model.powerContinuousW} W.`)
    }
  }
  for (const l of plan.listeners) {
    inside(`Person ${l.label || l.id}`, l)
    belowCeiling(`Person ${l.label || l.id}`, l.z)
  }
  for (const o of plan.objects) inside(`Object ${o.label || o.id}`, o)
  for (const b of plan.seats) {
    const where = `Seat block ${b.label || b.id}`
    inside(where, b)
    if (b.rows > MAX_ROWS) problems.push(`${where}: more than ${MAX_ROWS} rows.`)
    if (b.seatsPerRow > MAX_SEATS_PER_ROW) problems.push(`${where}: more than ${MAX_SEATS_PER_ROW} seats per row.`)
  }

  const seen = new Set<string>()
  for (const item of [...plan.speakers, ...plan.listeners, ...plan.objects, ...plan.seats]) {
    if (seen.has(item.id)) problems.push(`Two items share the id "${item.id}".`)
    seen.add(item.id)
  }
  return problems
}
