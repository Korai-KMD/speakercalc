import { useEffect, useRef, useState } from 'react'
import type { Room } from '../acoustics/geometry'
import { cycleLengthMs } from '../model/waves'

/** Pause at the end of each run before starting again, in real ms. */
const HOLD_REAL_MS = 800

export interface WaveClockSettings {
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
 * The sound-wave clock, shared by the flat and 3D views: time in ms of
 * sound since the signal started, running slowed down and looping once the
 * last wave has crossed the room. Only the component using it redraws each
 * frame.
 */
export function useWaveClock({ room, emit, speedMps, slowdown, playing, restartKey }: WaveClockSettings) {
  const [tMs, setTMs] = useState(0)
  const cycleMs = cycleLengthMs(room, emit, speedMps)
  const loopMs = cycleMs + HOLD_REAL_MS / slowdown

  // Keep the latest values for the animation loop without restarting it.
  const loop = useRef({ loopMs, slowdown })
  useEffect(() => {
    loop.current = { loopMs, slowdown }
  })

  useEffect(() => setTMs(0), [restartKey])

  useEffect(() => {
    if (!playing) return
    let frame = 0
    let last = performance.now()
    const tick = (now: number) => {
      const realDt = Math.min(now - last, 100) // don't jump after the tab was hidden
      last = now
      setTMs((t) => {
        const next = t + realDt / loop.current.slowdown
        return next > loop.current.loopMs ? 0 : next
      })
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing])

  return { tMs, cycleMs }
}

/** "t = 12.3 ms after the signal (100× slower)", held at the end of a run. */
export function clockText(tMs: number, cycleMs: number, slowdown: number): string {
  return `t = ${Math.min(tMs, cycleMs).toFixed(1)} ms after the signal (${slowdown}× slower)`
}
