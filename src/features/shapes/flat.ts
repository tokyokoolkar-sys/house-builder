// A prism lying flat (SPEC v50 rule 6): the knife's outline on the top of a floor or a flat roof. Its own z is up, its
// outline's x runs along `along` on the plan and the outline's z along `up`. Pure: read off the shape's own fields.
import type { FreeShape, Vec2 } from '../../core/types'

/** the pitch that lays a prism's face up */
export const FLAT_PITCH = -Math.PI / 2
const SAME = 1e-9

/** Whether the shape is a prism lying flat on no wall, its outline seen from above. */
export const isFlat = ({ kind, attach, rotation }: Pick<FreeShape, 'kind' | 'attach' | 'rotation'>): boolean =>
  kind === 'prism' && !attach && Math.abs(rotation.pitch - FLAT_PITCH) < SAME && Math.abs(rotation.roll) < SAME

/** The way a flat prism's outline runs on the plan, for its yaw: its x, and its z. */
export function flatAxes(yaw: number): { along: Vec2; up: Vec2 } {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)]
  return { along: { x: c, z: -s }, up: { x: -s, z: -c } }
}

/** The yaw whose outline x runs along this unit direction on the plan. */
export const yawAlong = (along: Vec2): number => Math.atan2(-along.z, along.x) + 0

/** A flat prism's outline on the plan, metres in the house, in its own order. */
export function planOutline({ at, rotation, outline = [] }: Pick<FreeShape, 'at' | 'rotation' | 'outline'>): Vec2[] {
  const { along, up } = flatAxes(rotation.yaw)
  // `at` is the middle of the outline's lowest line, as a prism's place on a wall is (geometry.ts prismOutline).
  const lowest = Math.min(...outline.map((p) => p.z))
  return outline.map((p) => ({ x: at.x + along.x * p.x + up.x * (p.z - lowest), z: at.z + along.z * p.x + up.z * (p.z - lowest) }))
}

/** A flat prism's middle on the plan: its outline's extent's. */
export function flatMiddle({ at, rotation, size }: Pick<FreeShape, 'at' | 'rotation' | 'size'>): Vec2 {
  const { up } = flatAxes(rotation.yaw)
  return { x: at.x + (up.x * size.y) / 2, z: at.z + (up.z * size.y) / 2 }
}

/** The place `at` that puts a flat prism's middle at `middle`. */
export function flatAt({ rotation, size }: Pick<FreeShape, 'rotation' | 'size'>, middle: Vec2): Vec2 {
  const { up } = flatAxes(rotation.yaw)
  return { x: middle.x - (up.x * size.y) / 2, z: middle.z - (up.z * size.y) / 2 }
}
