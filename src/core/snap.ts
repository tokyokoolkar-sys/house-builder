import { LOT_HALF, SNAP_RADIUS } from './constants'
import { distance } from './geometry'
import type { Vec2 } from './types'
import { useUI } from './ui'

/** The wall and room tools' grid step now, in metres (SPEC v9 Q15). */
export const wallStep = (): number => useUI.getState().gridSizes.wall

/** The points' grid step now: floors, voids, roofs, columns, stair feet. */
export const shapeStep = (): number => useUI.getState().gridSizes.shape

/** Round x and z to the nearest multiple of step. */
export function snapToGrid(p: Vec2, step: number): Vec2 {
  // Rounded to the nanometre, so a 0.1 m step gives 0.3, not 0.30000000000000004; "+ 0" turns -0 into 0,
  // so snapped points compare and serialise cleanly.
  const axis = (v: number) => Math.round(Math.round(v / step) * step * 1e9) / 1e9 + 0
  return { x: axis(p.x), z: axis(p.z) }
}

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

const clampAxis = (v: number) => Math.min(LOT_HALF, Math.max(-LOT_HALF, v))

export function clampToLot(p: Vec2): Vec2 {
  return { x: clampAxis(p.x), z: clampAxis(p.z) }
}
