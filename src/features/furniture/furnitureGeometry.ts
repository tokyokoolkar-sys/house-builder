// v18: a piece's drawn body (SPEC v18 rule 6). One merged geometry per piece, in the piece's own frame (x across, z back
// to front, y up), bottom at y = 0, centred on x and z, every part inside the w × d × h box. The per-kind massing is in
// geometry/kinds.ts. It is never mirrored here: the layer mirrors the mesh by `mirrored` (a scale of -1 on x).
// Geometries are memoised by their inputs and shared between pieces, so the layer never disposes them; a geometry
// dropped from the memo is left to the garbage collector for the same reason.
import type { BufferGeometry } from 'three'
import type { Furniture } from '../../core/types'
import { buildKindGeometry } from './geometry/kinds'

export type GeometryInput = Pick<Furniture, 'kind' | 'width' | 'depth' | 'height' | 'marks'>

/** how many bodies stay memoised: a drag resizes a piece through many sizes, and each is one entry */
const MEMO_LIMIT = 96
const memo = new Map<string, BufferGeometry>()

/** the memo's key: everything the geometry is made from */
export const geometryKey = ({ kind, width, depth, height, marks }: GeometryInput): string =>
  JSON.stringify([kind, width, depth, height, marks ?? []])

/** the piece's geometry, made once per set of inputs (least recently used ones are let go) */
export function furnitureGeometry(piece: GeometryInput): BufferGeometry {
  const key = geometryKey(piece)
  const hit = memo.get(key)
  if (hit) {
    memo.delete(key)
    memo.set(key, hit)
    return hit
  }
  const geometry = buildKindGeometry(piece)
  memo.set(key, geometry)
  if (memo.size > MEMO_LIMIT) {
    const oldest = memo.keys().next().value
    if (oldest !== undefined) memo.delete(oldest)
  }
  return geometry
}
