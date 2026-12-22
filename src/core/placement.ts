// A rigid change of place, and what it does to a point and a free shape (SPEC v8 Q10, v10 Q21). Pure, and apart from
// group.ts, which the store must not import: that reaches the drawn walls, which read the store as they load.
import { wrapAngle } from '../features/shapes/rings'
import type { FreeShape, Vec2 } from './types'

/**
 * A rigid change of place: mirror about `centre` (across the line through it along z for 'x',
 * along x for 'z'), then turn by `angle` radians about it, then move by `offset`.
 * Positive angles turn +x toward +z (a stair's dir 0 toward dir 1).
 */
export interface Placement {
  centre: Vec2
  mirror?: 'x' | 'z'
  angle?: number
  offset?: Vec2
}

export const IDENTITY: Placement = { centre: { x: 0, z: 0 } }

export function placePoint(p: Vec2, { centre, mirror, angle = 0, offset = { x: 0, z: 0 } }: Placement): Vec2 {
  let x = p.x - centre.x
  let z = p.z - centre.z
  if (mirror === 'x') x = -x
  if (mirror === 'z') z = -z
  const [c, s] = [Math.cos(angle), Math.sin(angle)]
  const turned = { x: x * c - z * s, z: x * s + z * c }
  // Rounded to a tenth of a millimetre so that turned and mirrored points still meet exactly.
  const tidy = (v: number) => Math.round(v * 1e4) / 1e4 + 0
  return { x: tidy(centre.x + turned.x + offset.x), z: tidy(centre.z + turned.z + offset.z) }
}

/**
 * A free shape in its new place (SPEC v10 Q21). Its centre moves as a point does, and a turn adds to its yaw (a
 * positive angle turns +x toward +z, which is a negative yaw). A mirror mirrors its pose: every kind is the same
 * across its own x (a prism once its outline is flipped there), so the mirrored shape is that flip and then a
 * proper turn, whose yaw is the old one negated (and half a turn more for a mirror front to back), whose roll is
 * negated and whose pitch stays.
 */
export function placedShape(shape: FreeShape, placement: Placement): FreeShape {
  const { mirror, angle = 0 } = placement
  const { yaw, pitch, roll } = shape.rotation
  const mirrored = mirror === 'x' ? -yaw : mirror === 'z' ? Math.PI - yaw : yaw
  const placed: FreeShape = {
    ...shape,
    at: placePoint(shape.at, placement),
    rotation: { yaw: wrapAngle(mirrored - angle), pitch, roll: mirror ? -roll + 0 : roll },
  }
  if (mirror && shape.outline) placed.outline = shape.outline.map(({ x, z }) => ({ x: -x + 0, z }))
  // An attached shape's `attach` is left as it is: insertClip carries it with its wall or leaves it on it.
  return placed
}
