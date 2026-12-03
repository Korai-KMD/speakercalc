/**
 * The worked sheet: every answer written out as formula, then numbers, then
 * result, so someone can check it with a calculator. Pure functions only.
 * All numbers come from src/acoustics via the level and delay helpers.
 */
import { distanceLossDb, powerGainDb, speedOfSound } from '../acoustics/acoustics'
import type { Point3 } from '../acoustics/geometry'
import { delaysAtListener } from './delays'
import { levelsAtListener, type Listener } from './listeners'
import type { SpeakerModel } from './library'
import { powerNeeds } from './power'
import { quietestAndLoudest, seatAsListener, seatLevels, type SeatBlock } from './seats'
import { foldbackLevels } from './foldback'
import { audienceSpeakers, type PlacedSpeaker } from './speakers'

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

/** The level working for one seat. */
export interface SeatWorking {
  label: string
  levels: Working[]
  total: Working | null
}

/** The quietest and loudest seat in a block, with their working. */
export interface SeatBlockSheet {
  block: SeatBlock
  seatCount: number
  quietest: SeatWorking | null
  loudest: SeatWorking | null
}

export interface WorkedSheet {
  speed: Working
  listeners: ListenerSheet[]
  seats: SeatBlockSheet[]
  /** What the performer at each foldback wedge hears. */
  foldback: Working[]
  /** Amplifier power for each speaker that covers at least one listener. */
  power: Working[]
}

export interface SheetInput {
  speakers: readonly PlacedSpeaker[]
  listeners: readonly Listener[]
  models: readonly SpeakerModel[]
  temperatureC: number
  offsetMs: number
  targetDb: number
  headroomDb: number
  seatBlocks?: readonly SeatBlock[]
}

const m = (v: number) => v.toFixed(2)
const db2 = (v: number) => v.toFixed(2)
const db1 = (v: number) => `${v.toFixed(1)} dB`
const ms1 = (v: number) => `${v.toFixed(1)} ms`
/** A number as typed by a person: no trailing zeros. */
const plain = (v: number) => String(Number(v.toFixed(2)))

/** "√(3.00² + 4.00² + 2.80²) = 5.68 m": how far apart two points are, through the air. */
function distanceStep(a: Point3, b: Point3, d: number): string {
  return `distance = √(${m(Math.abs(b.x - a.x))}² + ${m(Math.abs(b.y - a.y))}² + ${m(Math.abs(b.z - a.z))}²) = ${m(d)} m`
}

/** The level from each speaker at a listener (or seat), and the combined level, written out. */
function levelWorkings(
  listener: Listener,
  speakers: readonly PlacedSpeaker[],
  models: readonly SpeakerModel[],
): { levels: Working[]; total: Working | null; notes: string[] } {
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
  return { levels, total, notes }
}

export function buildWorkedSheet(input: SheetInput): WorkedSheet {
  const { listeners, models, temperatureC, offsetMs, targetDb, headroomDb } = input
  // Muted speakers are switched off and foldback faces the performers, so the
  // audience workings leave them out. Foldback gets its own section below.
  const speakers = audienceSpeakers(input.speakers)

  const speedMps = speedOfSound(temperatureC)
  const speed: Working = {
    title: `Speed of sound at ${plain(temperatureC)} °C`,
    formula: 'c = 331.3 + 0.606 × T',
    steps: [`c = 331.3 + 0.606 × ${plain(temperatureC)} = ${speedMps.toFixed(2)} m/s`],
    answer: `${speedMps.toFixed(1)} m/s`,
  }

  const power: Working[] = powerNeeds(speakers, listeners, models, targetDb, headroomDb)
    .filter((r) => r.furthest !== null)
    .map((r) => {
      const title = `${r.speaker.label} amplifier power`
      const formula = 'power = 10^((target + headroom − sensitivity + 20 × log10(distance)) ÷ 10)'
      const far = r.furthest as { listener: Listener; distanceM: number }
      const coverStep = `Nearest speaker for ${r.covers.map((l) => l.label).join(', ')}. Furthest: ${far.listener.label} at ${m(far.distanceM)} m`
      if (r.neededW === null || !r.model) {
        return { title, formula, steps: [coverStep], answer: '—', warning: r.problem }
      }
      const sens = r.model.sensitivityDb
      const exponent = (targetDb + headroomDb - sens + distanceLossDb(far.distanceM)) / 10
      const rated = r.model.powerContinuousW
      const setTo = `Set to ${Math.round(r.speaker.powerW)} W`
      const verdict =
        r.status === 'over-rating'
          ? `More than its ${rated} W rating.`
          : r.status === 'raise'
            ? `${setTo}: too low. Rated ${rated} W.`
            : `${setTo}: enough.`
      return {
        title,
        formula,
        steps: [
          coverStep,
          `power = 10^((${plain(targetDb)} + ${plain(headroomDb)} − ${plain(sens)} + 20 × log10(${m(far.distanceM)})) ÷ 10)`,
          `      = 10^((${plain(targetDb)} + ${plain(headroomDb)} − ${plain(sens)} + ${db2(distanceLossDb(far.distanceM))}) ÷ 10) = 10^${exponent.toFixed(3)} = ${r.neededW.toFixed(1)} W`,
        ],
        answer: `${Math.round(r.neededW)} W needed. ${verdict}`,
        warning:
          r.status === 'over-rating'
            ? 'Not enough even at full rated power: move it closer, add a delay speaker, or use a louder model.'
            : undefined,
      }
    })

  const foldback: Working[] = foldbackLevels(input.speakers, models).map((f) => {
    const title = `${f.speaker.label} foldback → performer`
    const formula = 'SPL = sensitivity + 10 × log10(power) − 20 × log10(distance)'
    const distance = `distance = ${m(f.distanceM)} m (performer to wedge)`
    if (f.splDb === null || !f.model) {
      return { title, formula, steps: [distance], answer: '—', warning: f.problem }
    }
    const sens = f.model.sensitivityDb
    return {
      title,
      formula,
      steps: [
        distance,
        `SPL = ${plain(sens)} + 10 × log10(${plain(f.speaker.powerW)}) − 20 × log10(${m(f.distanceM)})`,
        `    = ${plain(sens)} + ${db2(powerGainDb(f.speaker.powerW))} − ${db2(distanceLossDb(f.distanceM))} = ${db2(f.splDb)} dB`,
      ],
      answer: db1(f.splDb),
    }
  })

  return {
    speed,
    power,
    foldback,
    seats: (input.seatBlocks ?? []).map((block): SeatBlockSheet => {
      const levelsInBlock = seatLevels(block, speakers, models)
      const ends = quietestAndLoudest(levelsInBlock)
      const working = (seat: (typeof levelsInBlock)[number]['seat']): SeatWorking => {
        const w = levelWorkings(seatAsListener(seat), speakers, models)
        return { label: seat.label, levels: w.levels, total: w.total }
      }
      return {
        block,
        seatCount: levelsInBlock.length,
        quietest: ends ? working(ends.quietest.seat) : null,
        loudest: ends ? working(ends.loudest.seat) : null,
      }
    }),
    listeners: listeners.map((listener) => {
      const { levels, total, notes } = levelWorkings(listener, speakers, models)


      const delayResult = delaysAtListener(listener, speakers, temperatureC, offsetMs)
      const delays: Working[] = delayResult.rows.map((r) => {
        const dMain = r.mainDistanceM
        const work: Working = {
          title: `${r.speaker.label} delay, measured to ${listener.label}`,
          formula: 'delay = (dMain − dDelay) ÷ c × 1000 + offset',
          steps: [
            `dMain = ${m(dMain)} m (${r.linked ? 'linked' : 'nearest'} main speaker: ${r.main.label}), dDelay = ${m(r.delayDistanceM)} m`,
            `delay = (${m(dMain)} − ${m(r.delayDistanceM)}) ÷ ${speedMps.toFixed(2)} × 1000 + ${plain(offsetMs)}`,
            `      = ${r.travelMs.toFixed(2)} + ${plain(offsetMs)} = ${r.delayMs.toFixed(2)} ms`,
          ],
          answer: ms1(r.delayMs),
        }
        const verdict = {
          ok: 'heard as one sound from the stage',
          early: 'arrives before the stage, so the sound seems to come from this speaker',
          echo: 'too late: heard as an echo',
        }[r.timing]
        const gap = r.gapMs.toFixed(1)
        work.steps.push(
          `Set on ${r.speaker.label}: ${r.settingMs.toFixed(1)} ms, so it arrives ${gap} ms after the stage sound (${verdict})`,
        )
        if (r.timing !== 'ok') {
          work.warning = `${r.speaker.label} is set to ${r.settingMs.toFixed(1)} ms but needs ${r.delayMs.toFixed(1)} ms for ${listener.label}.`
        }
        if (r.behindMain) {
          work.steps = [work.steps[0]]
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
