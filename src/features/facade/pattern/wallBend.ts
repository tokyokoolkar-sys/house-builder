// v38 (SPEC v38 rules 1 and 8): a curved wall side's face drawn on its line. Face metres x run along the line (the face
// `gap` out, faceLine), so a copy at x stands at the angle x / radius of the line; its frame sits on the face there
// (the copy's own z then carries it `gap` out, as on a straight wall), along the curve's tangent (a → b) and out of
// the face. The frames are a straight wall's (wallFaceMatrix): mirrored on the left face as there. Pure numbers.
import { Matrix4 } from 'three'
import type { Side, Wall } from '../../../core/types'
import { wallSides } from '../../../core/wallFaces'
import { arcLength, leftNormalAt, pointAt, tangentAt } from '../../walls/arc'
import { CURVE_PIECE, faceLine, FACE_RADIUS_MIN } from '../facadeGeometry'
import { bendOf, type FaceBend } from './faceBend'

const SIGN: Record<Side, 1 | -1> = { left: 1, right: -1 }

/**
 * The bend of a curved wall side's face standing at height `base` (its bottom, in the level's space); null on a
 * straight wall or a line too tight to carry a pattern (FACE_RADIUS_MIN). Past either end the line carries straight on.
 */
export function wallFaceBend(wall: Wall, side: Side, gap: number, base: number): FaceBend | null {
  const line = faceLine(wall, side, gap)
  if (!line || line.radius <= FACE_RADIUS_MIN) return null
  const { ratio } = line
  const reach = wallSides(wall)[side]
  // The face's length along its line: the centre line's arc scaled, as patternFaceOf measures it.
  const end = arcLength(wall) * ratio
  const place = (x: number, target = new Matrix4()) => {
    const at = Math.min(end, Math.max(0, x))
    const along = at / ratio
    const p = pointAt(wall, along)
    const t = tangentAt(wall, along)
    const n = leftNormalAt(wall, along)
    const [ox, oz] = [SIGN[side] * n.x, SIGN[side] * n.z]
    const [fx, fz] = [p.x + ox * reach, p.z + oz * reach]
    return target.set(t.x, 0, ox, fx - t.x * at, 0, 1, 0, base, t.z, 0, oz, fz - t.z * at, 0, 0, 0, 1)
  }
  const count = Math.max(1, Math.ceil(end / CURVE_PIECE - 1e-9))
  const nodes = Array.from({ length: count - 1 }, (_, i) => (end * (i + 1)) / count)
  return bendOf(0, end, place, nodes, JSON.stringify([wall.a, wall.b, wall.bulge, wall.thickness, wall.offset ?? 0, side, gap, base]))
}
