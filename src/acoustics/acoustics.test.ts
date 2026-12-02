import { describe, expect, it } from 'vitest'
import data from './hand-calculations.json'
import {
  amplifierPower,
  combineLevels,
  dbToAmplitude,
  delayTime,
  distanceLossDb,
  powerGainDb,
  powerForIncrease,
  speedOfSound,
  splAtDistance,
  travelTimeMs,
  TWICE_AS_LOUD_DB,
} from './acoustics'

/**
 * Every expected number in this file comes from hand-calculations.json.
 * Rule tests (e.g. "6 dB less at double the distance") compare the
 * functions with themselves and need no data.
 */

type Values = Record<string, number | number[] | null | undefined>
interface Case {
  id: string
  inputs: Values
  expected: Values
}

const tolerance = data.tolerance

/** Look up a case by id. Fails if it is missing. */
function getCase(id: string): Case {
  const found = (data.cases as Case[]).find((c) => c.id === id)
  if (!found) throw new Error(`No case "${id}" in hand-calculations.json`)
  return found
}

/** A single number from a case. A null (not yet worked out) fails the test. */
function num(values: Values, key: string, id: string): number {
  const v = values[key]
  if (typeof v !== 'number') {
    throw new Error(`Case "${id}": "${key}" is ${JSON.stringify(v)}, expected a number`)
  }
  return v
}

/** Passes when actual is within the tolerance of expected. */
function expectWithin(actual: number, expected: number, tol: number) {
  expect(Math.abs(actual - expected), `got ${actual}, expected ${expected} ± ${tol}`).toBeLessThanOrEqual(tol)
}

describe('speed of sound', () => {
  it('matches the value you chose for 20 °C', () => {
    const c = getCase('speed-of-sound-20c')
    expectWithin(
      speedOfSound(num(c.inputs, 'temperatureC', c.id)),
      num(c.expected, 'metresPerSecond', c.id),
      tolerance.metresPerSecond,
    )
  })

  it('is faster on a 35 °C day', () => {
    expect(speedOfSound(35)).toBeGreaterThan(speedOfSound(20))
  })
})

describe('SPL at a distance from one speaker', () => {
  const splCase = (id: string) => {
    const c = getCase(id)
    expectWithin(
      splAtDistance(
        num(c.inputs, 'sensitivityDb', id),
        num(c.inputs, 'powerW', id),
        num(c.inputs, 'distanceM', id),
      ),
      num(c.expected, 'splDb', id),
      tolerance.db,
    )
  }

  it('matches the worked example', () => {
    splCase('worked-example')
  })

  it('matches exercises 1, 2 and 7', () => {
    splCase('exercise-1')
    splCase('exercise-2')
    splCase('exercise-7')
  })

  it('drops by about 6 dB when the distance doubles', () => {
    const drop = splAtDistance(97, 100, 8) - splAtDistance(97, 100, 16)
    expectWithin(drop, 6, tolerance.db)
  })

  it('rises by about 3 dB when the power doubles', () => {
    const rise = splAtDistance(97, 200, 8) - splAtDistance(97, 100, 8)
    expectWithin(rise, 3, tolerance.db)
  })

  it('is sensitivity + power gain - distance loss (the parts shown on the worked sheet)', () => {
    expectWithin(
      splAtDistance(96, 50, 4),
      96 + powerGainDb(50) - distanceLossDb(4),
      0.000001,
    )
  })

  it('throws a RangeError at 0 m or 0 W (CLAUDE.md edge cases)', () => {
    expect(() => splAtDistance(97, 100, 0)).toThrow(RangeError)
    expect(() => splAtDistance(97, 0, 8)).toThrow(RangeError)
    expect(() => splAtDistance(97, 100, -1)).toThrow(RangeError)
  })
})

describe('combining several speakers', () => {
  it('matches exercises 3a and 3b', () => {
    for (const id of ['exercise-3a', 'exercise-3b']) {
      const c = getCase(id)
      const levels = c.inputs.levelsDb
      if (!Array.isArray(levels)) throw new Error(`Case "${id}": levelsDb is not a list`)
      expectWithin(combineLevels(levels), num(c.expected, 'totalDb', id), tolerance.db)
    }
  })

  it('one speaker on its own is unchanged', () => {
    expectWithin(combineLevels([95]), 95, tolerance.db)
  })
})

describe('delay time', () => {
  const delayInputs = (id: string) => {
    const c = getCase(id)
    return {
      c,
      args: [
        num(c.inputs, 'mainDistanceM', id),
        num(c.inputs, 'delayDistanceM', id),
        num(c.inputs, 'temperatureC', id),
        num(c.inputs, 'offsetMs', id),
      ] as const,
    }
  }

  it('matches exercises 4 and 5', () => {
    for (const id of ['exercise-4', 'exercise-5']) {
      const { c, args } = delayInputs(id)
      expectWithin(delayTime(...args), num(c.expected, 'delayMs', id), tolerance.ms)
    }
  })

  it('includes the precedence offset', () => {
    const withOffset = delayTime(20, 5, 20, 15)
    const withoutOffset = delayTime(20, 5, 20, 0)
    expectWithin(withOffset - withoutOffset, 15, tolerance.ms)
  })

  it('uses a 15 ms offset by default (CLAUDE.md)', () => {
    expectWithin(delayTime(20, 5, 20) - delayTime(20, 5, 20, 0), 15, tolerance.ms)
  })

  it('gets shorter on a hot day', () => {
    expect(delayTime(20, 5, 35, 15)).toBeLessThan(delayTime(20, 5, 20, 15))
  })

  it('is never negative: 0 ms when the delay speaker is further away than the mains', () => {
    expect(delayTime(5, 20, 20, 15)).toBe(0)
  })
})

describe('amplifier power for a target SPL', () => {
  it('matches exercise 6', () => {
    const c = getCase('exercise-6')
    expectWithin(TWICE_AS_LOUD_DB, num(c.expected, 'increaseDb', c.id), tolerance.db)
    expectWithin(
      powerForIncrease(num(c.inputs, 'startPowerW', c.id), TWICE_AS_LOUD_DB),
      num(c.expected, 'powerW', c.id),
      tolerance.w,
    )
  })

  it('needs ten times the power for 10 dB more', () => {
    const quiet = amplifierPower(100, 97, 8, 0)
    const loud = amplifierPower(110, 97, 8, 0)
    expectWithin(loud / quiet, 10, 0.001)
  })

  it('reverses splAtDistance: that power gives back the target level', () => {
    const powerW = amplifierPower(100, 97, 8, 0)
    expectWithin(splAtDistance(97, powerW, 8), 100, tolerance.db)
  })

  it('adds 6 dB of headroom by default (4× the power, CLAUDE.md)', () => {
    expectWithin(amplifierPower(100, 97, 8) / amplifierPower(100, 97, 8, 0), 10 ** 0.6, 0.001)
  })

  it('throws a RangeError at 0 m', () => {
    expect(() => amplifierPower(100, 97, 0)).toThrow(RangeError)
  })
})

describe('dbToAmplitude (audio gain for the listening test)', () => {
  it('is 1 at 0 dB', () => {
    expect(dbToAmplitude(0)).toBe(1)
  })

  it('doubles the amplitude for about +6 dB, and is 10 times for +20 dB', () => {
    expectWithin(dbToAmplitude(6.0206), 2, 0.0001)
    expectWithin(dbToAmplitude(20), 10, 0.0001)
  })
})

describe('travel time', () => {
  it('matches the travel part of exercise 4: 15 m at 20 °C is the delay minus the offset', () => {
    const c = getCase('exercise-4')
    expectWithin(
      travelTimeMs(15, 20) + num(c.inputs, 'offsetMs', c.id),
      num(c.expected, 'delayMs', c.id),
      tolerance.ms,
    )
  })
})
