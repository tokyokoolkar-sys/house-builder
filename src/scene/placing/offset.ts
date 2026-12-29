// Where a group being placed sits (SPEC v8 Q16).
import type { Placement } from '../../core/placement'
import type { Vec2 } from '../../core/types'

const STEP = 0.05
const FINE_STEP = 0.01

/** The move that brings the group's centre to the pointer, in steps of 0.05 m (0.01 m when fine). */
export function groupOffset(pointer: Vec2, centre: Vec2, fine: boolean): Vec2 {
  const step = fine ? FINE_STEP : STEP
  const snap = (v: number) => Math.round(Math.round(v / step) * step * 100) / 100 + 0
  return { x: snap(pointer.x - centre.x), z: snap(pointer.z - centre.z) }
}

/**
 * v57 (SPEC v57 rule 12): where a group goes that is turned while it waits, with its middle brought to the pointer by `offset`. It turns about
 * the nearest point of the grid, so that what stood on that stays on it.
 */
export const placedBy = (centre: Vec2, turns: number, offset: Vec2): Placement =>
  turns === 0 ? { centre: { x: 0, z: 0 }, offset } : { centre: groupOffset(centre, { x: 0, z: 0 }, false), angle: (turns * Math.PI) / 2, offset }
