// v55 (SPEC v55 rule 37): where the bar stands on screen, in pixels of the window. Pure; BarTracker asks it every frame.

export interface ScreenRect {
  left: number
  top: number
  right: number
  bottom: number
}

export type BarSpot = 'above' | 'below' | 'docked'

export interface BarPlaceInput {
  /** the thing on screen with every arrow it shows; null when it is behind the camera or drawn by nothing */
  target: ScreenRect | null
  bar: { width: number; height: number }
  view: { width: number; height: number }
  /** the right end of what stands at the left: the storeys, and More while it is open */
  left: number
  /** the left end of what stands at the right: the wide panel while it is open, or the window's edge */
  right: number
  /** v57: the left end and the bottom of what stands in the corner under the top bar: a challenge's brief */
  corner?: { left: number; bottom: number } | null
  /** the bottom of the top bar */
  ceiling: number
  /** the top of the row of tools, or of the open strip over it */
  floor: number
  /** where it stood in the frame before; null when it was not shown */
  last: BarSpot | null
}

export interface BarPlace {
  x: number
  y: number
  spot: BarSpot
}

/** between the bar and the thing with its arrows */
export const CLEAR = 12
/** between the bar and everything that stands at the window's edges */
export const EDGE_GAP = 12
/** at its two ends, as the strip has */
export const SIDE_GAP = 16
/** in a window narrower than this it always stands over the row of tools */
export const NARROW = 1024
/** a thing wider or higher than this share of the view fills it */
const FILLS = 0.8
/** over this much height under what stands in the corner the bar comes back to its place: it slides, it does not jump */
const SLIDE = 96
/** how much room another place must have to spare before the bar goes there */
export const STAY_PX = 24

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high))

/**
 * Above the thing; below it when there is no room above; over the row of tools when there is room for neither. It leaves a
 * place as soon as it has no room there, and goes to a better one only with STAY_PX to spare: so no place is taken and
 * left again by a camera that trembles.
 */
export function barPlace({ target, bar, view, left, right, corner = null, ceiling, floor, last }: BarPlaceInput): BarPlace {
  const [low, high] = [ceiling + EDGE_GAP, floor - EDGE_GAP - bar.height]
  /** its right end at this height: left of the corner's card, and of the window's edge once it is well under it */
  const end = (y: number) => (corner ? corner.left + (right - corner.left) * clamp((y - corner.bottom - EDGE_GAP) / SLIDE, 0, 1) : right)
  const place = (middle: number, y: number, spot: BarSpot): BarPlace => ({ x: Math.round(clamp(middle - bar.width / 2, left + SIDE_GAP, end(y) - bar.width - SIDE_GAP)), y: Math.round(y), spot })
  const docked = place(view.width / 2, high, 'docked')
  if (!target || view.width < NARROW) return docked

  const spare = (spot: BarSpot) => (last === null || last === spot ? 0 : STAY_PX)
  // Beside it at all: it is in the view and does not fill it.
  const away = last === 'docked' ? STAY_PX : 0
  const seen = target.right >= away && target.left <= view.width - away && target.bottom >= away && target.top <= view.height - away
  const fits = target.right - target.left <= view.width * FILLS - away && target.bottom - target.top <= view.height * FILLS - away
  if (!seen || !fits) return docked

  const middle = (target.left + target.right) / 2
  const above = target.top - CLEAR - bar.height
  if (above - low >= spare('above')) return place(middle, Math.min(above, high), 'above')
  const below = target.bottom + CLEAR
  if (high - below >= spare('below')) return place(middle, Math.max(below, low), 'below')
  return docked
}
