// The three.js geometry of a part bent along a curved wall (bentOpening.ts), and of a flat part (openingModel.ts).
import { BoxGeometry, BufferGeometry, Float32BufferAttribute } from 'three'
import { metricUVs } from '../finishes/uv'
import type { BentPart } from './bentOpening'
import type { OpeningPart, Vec3Tuple } from './openingModel'
import { profileMesh } from './profileMesh'

export function bentGeometry({ positions, normals, uvs, indices }: BentPart): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  return geometry
}

/** A flat part's geometry: a box with its texture in metres, or (v16) the part's outline, stood up. */
export function partGeometry(part: OpeningPart): BufferGeometry {
  if (part.outline) return bentGeometry(profileMesh(part))
  const [x, y, z] = part.size
  return metricUVs(new BoxGeometry(x, y, z))
}

/** Where a flat part's mesh stands: a box at its middle; an outline's points are already the opening's own. */
export const partPosition = (part: OpeningPart): Vec3Tuple => (part.outline ? [0, 0, 0] : part.position)
