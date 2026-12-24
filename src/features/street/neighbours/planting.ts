// v53 (SPEC v53 rules 33 and 41): where the trees of a house's garden stand.
import type { Random } from '../../../core/random'
import type { HousePlant, Rect } from './neighbour'

/** Whether two rectangles are apart by at least `gap`. */
export const apart = (a: Rect, b: Rect, gap = 0): boolean => a.x1 + gap <= b.x0 || b.x1 + gap <= a.x0 || a.z1 + gap <= b.z0 || b.z1 + gap <= a.z0

/** Whether a spot is more than `gap` from every way. */
export const offWays = (ways: readonly Rect[], x: number, z: number, gap: number): boolean => ways.every((p) => x < p.x0 - gap || x > p.x1 + gap || z < p.z0 - gap || z > p.z1 + gap)

export interface Ground {
  /** how wide the lot is */
  w: number
  /** the drive and the paths, which no trunk stands in */
  ways: readonly Rect[]
  /** what no crown hangs over */
  taken: readonly Rect[]
  /** those that stand already; the trees go in with them */
  plants: HousePlant[]
}

/** Plants trees one by one, `wide` across the crown, between two depths of the lot; false where there was no room for one. */
export function treePlanter(r: Random, { w, ways, taken, plants }: Ground): (kind: HousePlant['kind'], wide: number, far: number, near: number) => boolean {
  const crowns: Rect[] = []
  return (kind, wide, far, near) => {
    const reach = wide / 2
    const [x, z] = [w / 2 - reach - 0.05, [far + reach + 0.05, near - reach - 0.05]]
    if (x < 0 || z[1] < z[0]) return false
    for (let i = 0; i < 24; i += 1) {
      const at = { x: r.range(-x, x), z: r.range(z[0], z[1]) }
      const crown: Rect = { x0: at.x - reach, x1: at.x + reach, z0: at.z - reach, z1: at.z + reach }
      if (!offWays(ways, at.x, at.z, 0.45) || taken.some((f) => !apart(crown, f)) || crowns.some((c) => !apart(crown, c, -0.4))) continue
      if (plants.some((p) => Math.hypot(p.x - at.x, p.z - at.z) < 0.9)) continue
      crowns.push(crown)
      plants.push({ kind, ...at, y: 0 })
      return true
    }
    return false
  }
}
