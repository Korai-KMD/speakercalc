/**
 * The acoustics formulas from CLAUDE.md. Pure functions: numbers in,
 * numbers out. Units are in each parameter name and doc comment.
 */

/** Default precedence (Haas) offset added to a delay speaker, in ms. */
export const DEFAULT_OFFSET_MS = 15

/** Default headroom added on top of a target level, in dB. */
export const DEFAULT_HEADROOM_DB = 6

/** How many dB counts as "twice as loud" in this app. */
export const TWICE_AS_LOUD_DB = 10

function requirePositive(value: number, name: string): void {
  if (!(value > 0)) {
    throw new RangeError(`${name} must be greater than 0, got ${value}`)
  }
}

/** Speed of sound in m/s at an air temperature in °C: c = 331.3 + 0.606 × T. */
export function speedOfSound(temperatureC: number): number {
  return 331.3 + 0.606 * temperatureC
}

/**
 * Level in dB SPL at a distance from one speaker (inverse square law):
 * SPL = sensitivity + 10·log10(power) − 20·log10(distance).
 * Throws a RangeError if power or distance is 0 or less.
 */
export function splAtDistance(sensitivityDb: number, powerW: number, distanceM: number): number {
  return sensitivityDb + powerGainDb(powerW) - distanceLossDb(distanceM)
}

/** Level added by amplifier power, in dB: 10·log10(power). Throws if power is 0 or less. */
export function powerGainDb(powerW: number): number {
  requirePositive(powerW, 'Power (W)')
  return 10 * Math.log10(powerW)
}

/** Level lost over distance (inverse square law), in dB: 20·log10(distance). Throws if 0 or less. */
export function distanceLossDb(distanceM: number): number {
  requirePositive(distanceM, 'Distance (m)')
  return 20 * Math.log10(distanceM)
}

/** Total level in dB from several sources: 10·log10(Σ 10^(L/10)). */
export function combineLevels(levelsDb: readonly number[]): number {
  if (levelsDb.length === 0) {
    throw new RangeError('Need at least one level to combine')
  }
  const sum = levelsDb.reduce((total, level) => total + 10 ** (level / 10), 0)
  return 10 * Math.log10(sum)
}

/** Time sound takes to travel a distance, in ms: distance ÷ c × 1000. */
export function travelTimeMs(distanceM: number, temperatureC: number): number {
  return (distanceM / speedOfSound(temperatureC)) * 1000
}

/**
 * Delay in ms for a delay speaker, measured to one listener:
 * (dMain − dDelay) / c × 1000 + offset. Never below 0 ms.
 */
export function delayTime(
  mainDistanceM: number,
  delayDistanceM: number,
  temperatureC: number,
  offsetMs: number = DEFAULT_OFFSET_MS,
): number {
  const travelMs = ((mainDistanceM - delayDistanceM) / speedOfSound(temperatureC)) * 1000
  return Math.max(0, travelMs + offsetMs)
}

/**
 * Amplifier power in W for a target level at a distance, plus headroom:
 * 10^((target + headroom − sensitivity + 20·log10(distance)) / 10).
 * Throws a RangeError if distance is 0 or less.
 */
export function amplifierPower(
  targetSplDb: number,
  sensitivityDb: number,
  distanceM: number,
  headroomDb: number = DEFAULT_HEADROOM_DB,
): number {
  requirePositive(distanceM, 'Distance (m)')
  return 10 ** ((targetSplDb + headroomDb - sensitivityDb + 20 * Math.log10(distanceM)) / 10)
}

/** Power in W needed to raise the level by a number of dB from a starting power. */
export function powerForIncrease(startPowerW: number, increaseDb: number): number {
  requirePositive(startPowerW, 'Starting power (W)')
  return startPowerW * 10 ** (increaseDb / 10)
}

/**
 * Signal amplitude (gain) for a level change in dB: 10^(dB/20).
 * +6 dB doubles the amplitude; 0 dB leaves it unchanged. Used for audio gain,
 * which scales amplitude, not power.
 */
export function dbToAmplitude(db: number): number {
  return 10 ** (db / 20)
}
