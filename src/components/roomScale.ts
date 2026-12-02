import { createContext } from 'react'
import type { Box } from '../model/zoom'

export interface RoomScale {
  /** Size unit for symbols, lines and text, in metres. Shrinks as you zoom in, so they stay the same size on screen. */
  unit: number
  /** The part of the room drawing currently on screen, in metres (SVG units). */
  visible: Box
}

/** Set by RoomView for drawing layered on the room (the sound waves). */
export const RoomScaleContext = createContext<RoomScale | null>(null)
