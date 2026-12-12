// The union of placed solids (SPEC v16 rule 17), shared by the originals' union (JoinMeshes) and a repeat's copies of
// a join (JoinCopies). A placed part is its shape's solid and its world matrix; the union is made again only when a
// part changes, so the placement is kept as JSON.
import { BufferGeometry, Matrix4 } from 'three'
import { unionGeometry } from '../../../core/csg'
import { shapeLocalGeometry, type ShapeSolid } from '../geometry'

/** The placed parts as JSON: each one's solid, and its world matrix elements. */
export function placedParts(parts: readonly { shape: ShapeSolid; elements: readonly number[] }[]): string {
  return JSON.stringify(parts.map(({ shape, elements }) => [JSON.stringify({ kind: shape.kind, mode: shape.mode, size: shape.size, outline: shape.outline }), elements]))
}

/** The union of placed parts (see placedParts), or the reason it could not be made. */
export function unionOf(placed: string): BufferGeometry | Error {
  const parts: BufferGeometry[] = []
  try {
    for (const [solid, elements] of JSON.parse(placed) as [string, number[]][]) {
      const local = shapeLocalGeometry(JSON.parse(solid) as ShapeSolid)
      parts.push(local.applyMatrix4(new Matrix4().fromArray(elements)))
    }
    return unionGeometry(parts)
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error))
  } finally {
    for (const part of parts) part.dispose()
  }
}
