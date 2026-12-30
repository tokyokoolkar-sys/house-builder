// The three.js geometry of a part bent along a curved wall (bentOpening.ts), and of a flat part (openingModel.ts).
import { BoxGeometry, BufferGeometry, Float32BufferAttribute } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { metricUVs } from '../finishes/uv'
import type { BentPart } from './bentOpening'
import type { OpeningPart, PartMesh, Vec3Tuple } from './openingModel'
import { profileMesh } from './profileMesh'

export function bentGeometry({ positions, normals, uvs, indices }: PartMesh): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  return geometry
}

/** v57: one geometry of several bent parts, as they stand in the world: the same triangles as each on its own. */
export function mergedBentGeometry(parts: readonly BentPart[]): BufferGeometry {
  const pieces = parts.map(bentGeometry)
  const merged = mergeGeometries(pieces)
  pieces.forEach((piece) => piece.dispose())
  if (!merged) throw new Error('Parts of one material differ in their attributes')
  return merged
}

/** v57: one geometry of several flat parts, each where it stands (partPosition): the same triangles as each on its own. */
export function mergedGeometry(parts: readonly OpeningPart[]): BufferGeometry {
  const pieces = parts.map((part) => partGeometry(part).translate(...partPosition(part)))
  const merged = mergeGeometries(pieces)
  pieces.forEach((piece) => piece.dispose())
  if (!merged) throw new Error('Parts of one material differ in their attributes')
  return merged
}

/** A flat part's geometry: a box with its texture in metres, or (v16) the part's outline, stood up, or (v34) a ring, or (v57) its triangles. */
export function partGeometry(part: OpeningPart): BufferGeometry {
  if (part.mesh) return bentGeometry(part.mesh)
  if (part.outline) return bentGeometry(profileMesh(part))
  if (part.ring !== undefined) return ringGeometry(part.size, part.ring)
  const [x, y, z] = part.size
  const box = metricUVs(new BoxGeometry(x, y, z), part.material === 'leaf')
  return part.slant ? slanted(box, part.slant) : box
}

/**
 * v34: a box `size` with a rectangular hole through its depth, leaving a band `band` wide all round (OpeningPart.ring):
 * its head and foot run the whole width, its two sides between them, as one geometry.
 */
function ringGeometry([x, y, z]: Vec3Tuple, band: number): BufferGeometry {
  const side = y - 2 * band
  const pieces = [
    new BoxGeometry(x, band, z).translate(0, (y - band) / 2, 0),
    new BoxGeometry(x, band, z).translate(0, -(y - band) / 2, 0),
    new BoxGeometry(band, side, z).translate(-(x - band) / 2, 0, 0),
    new BoxGeometry(band, side, z).translate((x - band) / 2, 0, 0),
  ]
  const ring = mergeGeometries(pieces)
  pieces.forEach((piece) => piece.dispose())
  return ring
}

/** v16: a box with its two x ends cut on a slant (OpeningPart.slant), its end faces' normals turned to match. */
function slanted(box: BufferGeometry, [start, end]: [number, number]): BufferGeometry {
  const position = box.getAttribute('position')
  const normal = box.getAttribute('normal')
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i)
    const z = position.getZ(i)
    position.setX(i, x + (x > 0 ? end : start) * z)
    const nx = normal.getX(i)
    if (Math.abs(nx) > 0.5) {
      // The face x - s z = constant looks along (1, 0, -s), outwards.
      const s = nx > 0 ? end : start
      const length = Math.hypot(1, s)
      normal.setXYZ(i, nx / length, 0, (-s * Math.sign(nx)) / length)
    }
  }
  position.needsUpdate = true
  normal.needsUpdate = true
  return box
}

/** Where a flat part's mesh stands: a box at its middle; an outline's points are already the opening's own. */
export const partPosition = (part: OpeningPart): Vec3Tuple => (part.outline ? [0, 0, 0] : part.position)
