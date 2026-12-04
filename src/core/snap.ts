import { LOT_HALF, SNAP_RADIUS } from './constants'
import { distance } from './geometry'
import type { Vec2 } from './types'

/** Round x and z to the nearest multiple of step. */
export function snapToGrid(p: Vec2, step: number): Vec2 {
  // "+ 0" turns -0 into 0, so snapped points compare and serialise cleanly.
  return { x: Math.round(p.x / step) * step + 0, z: Math.round(p.z / step) * step + 0 }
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
