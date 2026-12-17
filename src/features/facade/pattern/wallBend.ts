// v38 (SPEC v38 rules 1 and 8): a curved wall side's face drawn on its line. Face metres x run along the line (the face
// `gap` out, faceLine), so a copy at x stands at the angle x / radius of the line; its frame sits on the face there
// (the copy's own z then carries it `gap` out, as on a straight wall), along the curve's tangent (a → b) and out of
// the face. As a straight wall's frames (wallFaceMatrix), the left face's are mirrored; v38 review: the mirror stands in
// the group's frame (wallBendFrame), as a straight left face's does, so each copy's own matrix keeps its hand and three
// winds its faces the right way (it turns them only for a mirrored object). Pure numbers.
import { Matrix4 } from 'three'
import type { Side, Wall } from '../../../core/types'
import { wallSides } from '../../../core/wallFaces'
import { arcLength, arcOf, leftNormalAt, pointAt, tangentAt } from '../../walls/arc'
import { faceLine, FACE_RADIUS_MIN, linePieces } from '../facadeGeometry'
import { bendOf, type FaceBend } from './faceBend'

const SIGN: Record<Side, 1 | -1> = { left: 1, right: -1 }

/** A world mirror (z ↦ −z): its own inverse. */
const MIRROR = new Matrix4().makeScale(1, 1, -1)
const STILL = new Matrix4()

/**
 * The group frame a bent face's copies stand under: the left face's mirror (its bend's places are in the mirror's
 * space), none on the right. Shared: never written to.
 */
export const wallBendFrame = (side: Side): Matrix4 => (side === 'left' ? MIRROR : STILL)

/**
 * The bend of a curved wall side's face standing at height `base` (its bottom, in the level's space); null on a
 * straight wall or a line too tight to carry a pattern (FACE_RADIUS_MIN). Past either end the line carries straight on.
 * Its places are in the space of wallBendFrame(side): the level's, mirrored on the left face. v38 Part C (SPEC v38 rule
 * 14): a wrap's stretch may run on round the line past the wall's ends (`range`, face metres); the face's own when left out.
 */
export function wallFaceBend(wall: Wall, side: Side, gap: number, base: number, range?: { from: number; to: number }): FaceBend | null {
  const line = faceLine(wall, side, gap)
  if (!line || line.radius <= FACE_RADIUS_MIN) return null
  const { ratio } = line
  const reach = wallSides(wall)[side]
  // The face's length along its line: the centre line's arc scaled, as patternFaceOf measures it.
  const length = arcLength(wall) * ratio
  const [start, end] = range ? [range.from, range.to] : [0, length]
  const place = (x: number, target = new Matrix4()) => {
    const at = Math.min(end, Math.max(start, x))
    const along = at / ratio
    const p = pointAt(wall, along)
    const t = tangentAt(wall, along)
    const n = leftNormalAt(wall, along)
    const [ox, oz] = [SIGN[side] * n.x, SIGN[side] * n.z]
    const [fx, fz] = [p.x + ox * reach, p.z + oz * reach]
    target.set(t.x, 0, ox, fx - t.x * at, 0, 1, 0, base, t.z, 0, oz, fz - t.z * at, 0, 0, 0, 1)
    return side === 'left' ? target.premultiply(MIRROR) : target
  }
  const span = Math.max(0, end - start)
  const count = linePieces(span, ((arcOf(wall)?.sweep ?? 0) * span) / (length || 1))
  const nodes = Array.from({ length: count - 1 }, (_, i) => start + (span * (i + 1)) / count)
  const key = [wall.a, wall.b, wall.bulge, wall.thickness, wall.offset ?? 0, side, gap, base]
  return bendOf(start, end, place, nodes, JSON.stringify(range ? [...key, start, end] : key))
}
