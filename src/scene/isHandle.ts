import { Mesh, type Intersection } from 'three'

/** a handle puts its hit this near the eye or nearer, whatever it stands behind; nothing of a house is looked at from there */
const FIRST = 0.02

/**
 * Whether what a ray met is a handle: painted over everything, or one that puts itself in front of everything the ray meets
 * (the + along an edge paints nothing itself). Most of a house has a raycast of its own too, furniture and copies among it, so
 * that says nothing. The unseen footprint of a wall hung over the plan is painted last as well, and is the wall.
 */
export function isHandle({ object, distance }: Pick<Intersection, 'object' | 'distance'>): boolean {
  if (!(object instanceof Mesh) || object.name === 'hanging-footprint') return false
  const material = Array.isArray(object.material) ? object.material[0] : object.material
  return material?.depthTest === false || distance <= FIRST
}
