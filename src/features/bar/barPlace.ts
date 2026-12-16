// v37 prototype (?bar): where the bar stands on screen (DECISIONS v37 round 2 Q7). Pure.

export interface ScreenRect {
  left: number
  top: number
  right: number
  bottom: number
}

export interface BarPlaceInput {
  /** the selected object on screen, or null when it is behind the camera or drawn by nothing */
  target: ScreenRect | null
  bar: { width: number; height: number }
  view: { width: number; height: number }
  /** the bottom of the top bar: the bar stays below it */
  ceiling: number
  /** the top of the tool bar: the bar stays above it */
  floor: number
}

export type BarSpot = 'above' | 'below' | 'docked'

export interface BarPlace {
  x: number
  y: number
  spot: BarSpot
}

/** room left between the object and the bar for the arrows on its top or bottom and their labels */
export const HANDLE_CLEAR = 76
/** the bar's gap from the screen's edges and from the top and tool bars */
export const EDGE_GAP = 12
/** under this width the bar always docks above the tool bar */
export const NARROW = 1024
/** an object wider or taller than this share of the view fills it: the bar docks */
export const FILLS = 0.8

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), Math.max(low, high))

/**
 * Above the object, clear of its arrows; below it when there is no room above; docked above the tool bar when there
 * is room for neither, when the object fills the view or is off it, and on a window under NARROW wide.
 */
export function barPlace({ target, bar, view, ceiling, floor }: BarPlaceInput): BarPlace {
  const docked: BarPlace = { x: Math.round((view.width - bar.width) / 2), y: Math.round(floor - EDGE_GAP - bar.height), spot: 'docked' }
  if (!target || view.width < NARROW) return docked
  const offView = target.right < 0 || target.left > view.width || target.bottom < 0 || target.top > view.height
  const fills = target.right - target.left > view.width * FILLS || target.bottom - target.top > view.height * FILLS
  if (offView || fills) return docked
  const x = Math.round(clamp((target.left + target.right) / 2 - bar.width / 2, EDGE_GAP, view.width - bar.width - EDGE_GAP))
  const above = target.top - HANDLE_CLEAR - bar.height
  if (above >= ceiling + EDGE_GAP) return { x, y: Math.round(above), spot: 'above' }
  const below = target.bottom + HANDLE_CLEAR
  if (below + bar.height <= floor - EDGE_GAP) return { x, y: Math.round(below), spot: 'below' }
  return docked
}
