// The three.js geometry of a part bent along a curved wall (bentOpening.ts).
import { BufferGeometry, Float32BufferAttribute } from 'three'
import type { BentPart } from './bentOpening'

export function bentGeometry({ positions, normals, uvs, indices }: BentPart): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  return geometry
}
