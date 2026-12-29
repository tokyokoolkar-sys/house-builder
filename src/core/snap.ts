import { SNAP_RADIUS } from './constants'
import { distance } from './geometry'
import { FREE_STEP, snapsOff } from './noSnap'
import type { Vec2 } from './types'
import { useUI } from './ui'

/** The wall and room tools' grid step now, in metres (SPEC v9 Q15). v56: a centimetre with Alt held (SPEC v56 rule 11). */
export const wallStep = (): number => (snapsOff() ? FREE_STEP : useUI.getState().gridSizes.wall)

/** The points' grid step now: floors, voids, roofs, columns, stair feet. v56: a centimetre with Alt held. */
export const shapeStep = (): number => (snapsOff() ? FREE_STEP : useUI.getState().gridSizes.shape)

/** Round x and z to the nearest multiple of step. */
export function snapToGrid(p: Vec2, step: number): Vec2 {
  // Rounded to the nanometre, so a 0.1 m step gives 0.3, not 0.30000000000000004; "+ 0" turns -0 into 0,
  // so snapped points compare and serialise cleanly.
  const axis = (v: number) => Math.round(Math.round(v / step) * step * 1e9) / 1e9 + 0
  return { x: axis(p.x), z: axis(p.z) }
}

/** To the nanometre, as a grid point is: what is added up or measured along a line comes out a last digit beside its centimetre (v56). */
export const toNanometre = (v: number): number => Math.round(v * 1e9) / 1e9 + 0

/** A coordinate moved on by `by`: -7.27 and 5 are -2.27, not -2.2699999999999996 (v56). Not moved, it stays to the last digit. */
export const movedBy = (from: number, by: number): number => (by === 0 ? from + 0 : toNanometre(from + by))

/** The nearest of `points` within `radius` of p (as a copy), else null. */
export function snapToPoints(p: Vec2, points: readonly Vec2[], radius = SNAP_RADIUS): Vec2 | null {
  let best: Vec2 | null = null
  let bestDistance = radius
  for (const point of points) {
    const d = distance(p, point)
    if (d <= bestDistance) {
      best = point
      bestDistance = d
    }
  }
  return best ? { x: best.x, z: best.z } : null
}

// v19: clampToLot is core/lot's, given the doc.
