// A straight stair's size and footprint. The stair feature draws and edits it;
// slabs cut the footprint out of the level above.
import { STAIR_MAX_RISE, STAIR_TREAD } from './constants'
import type { Stair, Vec2 } from './types'

/** The unit step for each dir: 0 = +x, 1 = +z, 2 = -x, 3 = -z. */
export function stairDirection(dir: Stair['dir']): Vec2 {
  return [
    { x: 1, z: 0 },
    { x: 0, z: 1 },
    { x: -1, z: 0 },
    { x: 0, z: -1 },
  ][dir]
}

/** Risers needed so no step is taller than STAIR_MAX_RISE: 17 for a 3 m level. */
export const stairRisers = (height: number): number => Math.ceil(height / STAIR_MAX_RISE - 1e-9)

/** Each step's rise: the level height shared equally between the risers. */
export const stairRise = (height: number): number => height / stairRisers(height)

/** The top riser lands on the floor above, so there is one tread fewer than risers: 4.48 m for 3 m. */
export const stairLength = (height: number): number => (stairRisers(height) - 1) * STAIR_TREAD

/**
 * The stair's plan outline: foot-right, head-right, head-left, foot-left, where right is to the right of
 * someone climbing it (so every dir winds the same way). The slab above loses exactly this.
 */
export function stairFootprint(stair: Pick<Stair, 'at' | 'dir' | 'width'>, height: number): Vec2[] {
  const along = stairDirection(stair.dir)
  // Right of the climb direction, seen from above with x east and z south.
  const right = { x: -along.z, z: along.x }
  const half = stair.width / 2
  const length = stairLength(height)
  const corner = (forward: number, side: number): Vec2 => ({
    x: stair.at.x + along.x * forward + right.x * side,
    z: stair.at.z + along.z * forward + right.z * side,
  })
  return [corner(0, half), corner(length, half), corner(length, -half), corner(0, -half)]
}
