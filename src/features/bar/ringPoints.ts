// v55 (SPEC v55 rule 37): the rings the bar keeps clear of.
import { Vector3 } from 'three'
import { usePlacing } from '../../core/groupActions'
import { useHouse } from '../../core/store'
import type { FreeShape, HouseDoc } from '../../core/types'
import { isEditing, useUI } from '../../core/ui'
import { selectableIn } from '../../core/visibility'
import { turningRing } from '../../scene/group/gestures'
import { ringBasis, ringPoint, shapeRings } from '../shapes/rings'

const RING_POINTS = 16

const round = (at: (angle: number) => Vector3) => Array.from({ length: RING_POINTS }, (_, i) => at((i / RING_POINTS) * Math.PI * 2))

/** The shape selected alone, which has its own rings, those that lean it over standing up (SPEC v10 Q12). */
function shapeAlone(doc: HouseDoc): FreeShape | undefined {
  const { selected } = useUI.getState()
  const [one] = selected
  if (selected.length !== 1 || one.kind !== 'shape' || usePlacing.getState().placing || !selectableIn(doc, one)) return undefined
  return doc.shapes[one.id]
}

/** Points round the rings, in edit mode. v57: without it, the flat one is there all the time and thin, and the bar may cross it. */
export function ringPoints(): Vector3[] {
  if (!isEditing(useUI.getState())) return []
  const { doc } = useHouse.getState()
  const shape = shapeAlone(doc)
  if (shape) {
    return shapeRings(doc, shape).flatMap((ring) => {
      const basis = ringBasis(ring.normal)
      return round((angle) => ringPoint(ring, basis, angle))
    })
  }
  const ring = turningRing()
  return ring ? round((angle) => new Vector3(ring.centre.x + ring.radius * Math.cos(angle), ring.y, ring.centre.z + ring.radius * Math.sin(angle))) : []
}
