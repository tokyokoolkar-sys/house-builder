// Where a selected room's outline is drawn. A room runs along its walls' centre lines, so an outline
// drawn there would be buried in the walls; it is drawn just clear of their inner faces instead.
import { WALL_THICKNESS } from '../../core/constants'
import { signedArea } from '../../core/geometry'
import type { Vec2, Wall } from '../../core/types'
import { wallReach } from '../../core/wallFaces'

/** How far in from the centre lines: clear of the thickest of the room's walls (v12), and two centimetres of floor. */
export const outlineInset = (walls: readonly Pick<Wall, 'thickness' | 'offset'>[]) =>
  Math.max(WALL_THICKNESS / 2, ...walls.map(wallReach)) + 0.02
/** A sharp corner's miter point would run far into the room; it stops at this many insets from the corner. */
const MITER_LIMIT = 4

/** The ring moved inward by `d`, every corner on the miter of its two sides (either winding). */
export function insetRing(ring: readonly Vec2[], d: number): Vec2[] {
  const count = ring.length
  // Inward is the left of each edge for a counter-clockwise ring (area > 0 here), the right for clockwise.
  const orientation = signedArea(ring) > 0 ? 1 : -1
  const inward = ring.map((a, i) => {
    const b = ring[(i + 1) % count]
    const length = Math.hypot(b.x - a.x, b.z - a.z) || 1
    return { x: (-orientation * (b.z - a.z)) / length, z: (orientation * (b.x - a.x)) / length }
  })
  return ring.map((corner, i) => {
    const before = inward[(i - 1 + count) % count]
    const after = inward[i]
    const facing = Math.max(1 + before.x * after.x + before.z * after.z, 1e-6)
    const miter = { x: ((before.x + after.x) * d) / facing, z: ((before.z + after.z) * d) / facing }
    const reach = Math.hypot(miter.x, miter.z)
    const limit = MITER_LIMIT * d
    const shrink = reach > limit ? limit / reach : 1
    return { x: corner.x + miter.x * shrink, z: corner.z + miter.z * shrink }
  })
}
