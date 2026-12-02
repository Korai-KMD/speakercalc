/**
 * The worked sheet: every answer written out as formula, then numbers, then
 * result, so someone can check it with a calculator. Pure functions only.
 * All numbers come from src/acoustics via the level and delay helpers.
 */
import { distanceLossDb, powerGainDb, speedOfSound } from '../acoustics/acoustics'
import type { Point } from '../acoustics/geometry'
import { delaysAtListener } from './delays'
import { levelsAtListener, type Listener } from './listeners'
import type { SpeakerModel } from './library'
import type { PlacedSpeaker } from './speakers'

/** One answer with its working. */
export interface Working {
  title: string
  formula: string
  /** The formula with the numbers put in, one step per line. */
  steps: string[]
  answer: string
  warning?: string
}

export interface ListenerSheet {
  listener: Listener
  levels: Working[]
  total: Working | null
  delays: Working[]
  /** Why a level or delay could not be worked out, if it couldn't. */
  notes: string[]
}

export interface WorkedSheet {
  speed: Working
  listeners: ListenerSheet[]
}

export interface SheetInput {
  speakers: readonly PlacedSpeaker[]
  listeners: readonly Listener[]
  models: readonly SpeakerModel[]
  temperatureC: number
  offsetMs: number
}

const m = (v: number) => v.toFixed(2)
const db2 = (v: number) => v.toFixed(2)
const db1 = (v: number) => `${v.toFixed(1)} dB`
const ms1 = (v: number) => `${v.toFixed(1)} ms`
/** A number as typed by a person: no trailing zeros. */
const plain = (v: number) => String(Number(v.toFixed(2)))

/** "√(3.00² + 4.00²) = 5.00 m": how far apart two points are. */
function distanceStep(a: Point, b: Point, d: number): string {
  return `distance = √(${m(Math.abs(b.x - a.x))}² + ${m(Math.abs(b.y - a.y))}²) = ${m(d)} m`
}

export function buildWorkedSheet(input: SheetInput): WorkedSheet {
  const { speakers, listeners, models, temperatureC, offsetMs } = input

  const speedMps = speedOfSound(temperatureC)
  const speed: Working = {
    title: `Speed of sound at ${plain(temperatureC)} °C`,
    formula: 'c = 331.3 + 0.606 × T',
    steps: [`c = 331.3 + 0.606 × ${plain(temperatureC)} = ${speedMps.toFixed(2)} m/s`],
    answer: `${speedMps.toFixed(1)} m/s`,
  }

  return {
    speed,
    listeners: listeners.map((listener) => {
      const notes: string[] = []
      const levelResult = levelsAtListener(listener, speakers, models)

      const levels: Working[] = levelResult.rows.map((r) => {
        const title = `${r.speaker.label} → ${listener.label}`
        const formula = 'SPL = sensitivity + 10 × log10(power) − 20 × log10(distance)'
        const distance = distanceStep(listener, r.speaker, r.distanceM)
        if (r.splDb === null || !r.model) {
          return { title, formula, steps: [distance], answer: '—', warning: r.problem }
        }
        const sens = r.model.sensitivityDb
        return {
          title,
          formula,
          steps: [
            distance,
            `SPL = ${plain(sens)} + 10 × log10(${plain(r.speaker.powerW)}) − 20 × log10(${m(r.distanceM)})`,
            `    = ${plain(sens)} + ${db2(powerGainDb(r.speaker.powerW))} − ${db2(distanceLossDb(r.distanceM))} = ${db2(r.splDb)} dB`,
          ],
          answer: db1(r.splDb),
        }
      })

      let total: Working | null = null
      if (levelResult.totalDb !== null) {
        const terms = levelResult.rows.map((r) => `10^(${db2(r.splDb as number)}/10)`).join(' + ')
        total = {
          title: `Combined level at ${listener.label}`,
          formula: 'total = 10 × log10(10^(L1/10) + 10^(L2/10) + …)',
          steps: [`total = 10 × log10(${terms}) = ${db2(levelResult.totalDb)} dB`],
          answer: db1(levelResult.totalDb),
        }
      } else if (levelResult.problem) {
        notes.push(`Combined level: ${levelResult.problem}`)
      }

      const delayResult = delaysAtListener(listener, speakers, temperatureC, offsetMs)
      const delays: Working[] = delayResult.rows.map((r) => {
        const dMain = delayResult.mainDistanceM as number
        const work: Working = {
          title: `${r.speaker.label} delay, measured to ${listener.label}`,
          formula: 'delay = (dMain − dDelay) ÷ c × 1000 + offset',
          steps: [
            `dMain = ${m(dMain)} m (nearest main speaker: ${delayResult.main?.label}), dDelay = ${m(r.delayDistanceM)} m`,
            `delay = (${m(dMain)} − ${m(r.delayDistanceM)}) ÷ ${speedMps.toFixed(2)} × 1000 + ${plain(offsetMs)}`,
            `      = ${r.travelMs.toFixed(2)} + ${plain(offsetMs)} = ${r.delayMs.toFixed(2)} ms`,
          ],
          answer: ms1(r.delayMs),
        }
        if (r.behindMain) {
          work.steps = work.steps.slice(0, 1)
          work.warning = `${r.speaker.label} is further from ${listener.label} than the main speaker, so it needs no delay here. Set to 0 ms (the delay is never negative).`
        }
        return work
      })
      if (delayResult.problem && speakers.some((s) => s.role === 'delay')) {
        notes.push(`Delay times: ${delayResult.problem}`)
      }

      return { listener, levels, total, delays, notes }
    }),
  }
}
