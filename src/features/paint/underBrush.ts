// What the brush reaches where a ray hit the house (SPEC v8 Q6), v56 (SPEC v56 rule 4) with the sides of a slab told apart.
import { Mesh } from 'three'
import type { HouseDoc } from '../../core/types'
import type { PickHit } from '../../scene/highlight/pickMeshes'
import { faceAt, type SlabFace } from '../floors/slabFaces'
import { faceOwner, isLockedHit, slabTargetAt, targetAt, type Target } from './brush'

export interface UnderBrush {
  /** the part it paints; null when it is nothing the brush paints, or locked */
  target: Target | null
  locked: boolean
  /** a side or the underside of a slab, which the hover does not tell from the rest of it */
  slab: boolean
}

/** What the face of a slab that was hit is painted as; undefined where that is no side or underside of one. */
function slabFaceOf({ mesh, part, face, point }: PickHit): SlabFace | undefined {
  if (part !== 'slabEdge') return undefined
  return mesh instanceof Mesh && face !== undefined ? faceAt(mesh.geometry, face, point) : { kind: 'edge' }
}

export function underBrush(doc: HouseDoc, hit: PickHit | null): UnderBrush {
  if (!hit) return { target: null, locked: false, slab: false }
  const face = slabFaceOf(hit)
  // A rim, or an edge in its wall's paint, is locked with its opening or its wall.
  const owner = face && faceOwner(face)
  if (isLockedHit(doc, owner ? { selection: owner } : hit.tag)) return { target: null, locked: true, slab: !!face }
  return { target: face ? slabTargetAt(doc, hit.tag, face) : targetAt(doc, hit.tag, hit.part, hit.point), locked: false, slab: !!face }
}
