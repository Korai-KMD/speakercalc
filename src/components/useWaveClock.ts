import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { Room } from '../acoustics/geometry'
import { cycleLengthMs } from '../model/waves'

/** Pause at the end of each run before starting again, in real ms. */
const HOLD_REAL_MS = 800

/**
 * The one sound-wave clock: time in ms of sound since the signal started.
 * App runs it; the flat rings, the 3D bubbles and the report all read it,
 * so they always agree (and switching views doesn't restart anything).
 * Only the parts that read it redraw each frame, not the whole app.
 */
export class WaveClock {
  private tMs = 0
  private readonly listeners = new Set<() => void>()
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  get = () => this.tMs
  set(tMs: number) {
    if (tMs === this.tMs) return
    this.tMs = tMs
    for (const listener of this.listeners) listener()
  }
}

export interface WaveClockSettings {
  /** The shared clock (made once in App). */
  clock: WaveClock
  room: Room
  /** When each speaker fires, in ms. */
  emit: ReadonlyMap<string, number>
  speedMps: number
  /** Real milliseconds per millisecond of sound: 100 means 100 times slower. */
  slowdown: number
  playing: boolean
  /** Change this number to start again from 0. */
  restartKey: number
}

/**
 * Used once, in App: runs the clock slowed down while playing, looping once
 * the last wave has crossed the room (with a short pause at the end).
 */
export function useRunWaveClock({ clock, room, emit, speedMps, slowdown, playing, restartKey }: WaveClockSettings) {
  const loopMs = cycleLengthMs(room, emit, speedMps) + HOLD_REAL_MS / slowdown

  // Keep the latest values for the animation loop without restarting it.
  const loop = useRef({ loopMs, slowdown })
  useEffect(() => {
    loop.current = { loopMs, slowdown }
  })

  useEffect(() => clock.set(0), [clock, restartKey])

  useEffect(() => {
    if (!playing) return
    let frame = 0
    let last = performance.now()
    const tick = (now: number) => {
      const realDt = Math.min(now - last, 100) // don't jump after the tab was hidden
      last = now
      const next = clock.get() + realDt / loop.current.slowdown
      clock.set(next > loop.current.loopMs ? 0 : next)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [clock, playing])
}

/** In each view: the shared time now, and how long one run lasts. */
export function useWaveClock({ clock, room, emit, speedMps }: WaveClockSettings) {
  const tMs = useSyncExternalStore(clock.subscribe, clock.get)
  return { tMs, cycleMs: cycleLengthMs(room, emit, speedMps) }
}

/** "t = 12.3 ms after the signal (100× slower)", held at the end of a run. */
export function clockText(tMs: number, cycleMs: number, slowdown: number): string {
  return `t = ${Math.min(tMs, cycleMs).toFixed(1)} ms after the signal (${slowdown}× slower)`
}
