// v18: a piece's drawn body (SPEC v18 rule 6). Phase A draws every kind as a plain box of its body; track C owns this
// file and replaces the body of furnitureGeometry with each kind's massing. The contract stays: one geometry per piece,
// in the piece's own frame (x across, z back to front, y up), bottom at y = 0, centred on x and z, every part inside the
// w × d × h box. It is never mirrored here: the layer mirrors the mesh by `mirrored` (a scale of -1 on x).
// Geometries are memoised by their inputs and shared between pieces, so the layer never disposes them.
import { BoxGeometry, type BufferGeometry } from 'three'
import type { Furniture } from '../../core/types'
import { metricUVs } from '../finishes/uv'

export type GeometryInput = Pick<Furniture, 'kind' | 'width' | 'depth' | 'height' | 'marks'>

const cache = new Map<string, BufferGeometry>()

/** The memo's key: everything the geometry is made from. */
export const geometryKey = ({ kind, width, depth, height, marks }: GeometryInput): string => JSON.stringify([kind, width, depth, height, marks ?? []])

/** The plain box of the body, standing on y = 0. */
function plainBox({ width, depth, height }: GeometryInput): BufferGeometry {
  const box = metricUVs(new BoxGeometry(width, height, depth))
  box.translate(0, height / 2, 0)
  return box
}

/** The piece's geometry, made once per set of inputs. */
export function furnitureGeometry(piece: GeometryInput): BufferGeometry {
  const key = geometryKey(piece)
  let geometry = cache.get(key)
  if (!geometry) {
    geometry = plainBox(piece)
    cache.set(key, geometry)
  }
  return geometry
}
