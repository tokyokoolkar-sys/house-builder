// v57 (SPEC v57 rule 8): the dormer the next click on this roof places, as itself under the pointer, seen through a little; in red where
// none fits, as large as it would like to be.
import { useMemo } from 'react'
import { useHouse } from '../../core/store'
import type { RoofShape } from '../../core/types'
import { dormerAt, useDormerPlacing } from './dormerEdit'
import { dormerShape, faceOfDormer, roofFaces } from './dormers'
import type { EdgeFace } from './edgeSupports'
import { DormerMesh } from './RoofDormers'

/** `faces` is RoofMesh's key of the walls' faces the roof is built on, as for its dormers. */
export function WaitingDormer({ roof, top, faces }: { roof: RoofShape; top: number; faces: string }) {
  const at = useDormerPlacing((s) => s.at)
  const doc = useHouse((s) => s.doc)
  const planes = useMemo(() => roofFaces(roof, top, (JSON.parse(faces) as EdgeFace[] | null) ?? undefined), [roof, top, faces])
  const shown = useMemo(() => {
    if (!at) return null
    const { dormer, fits } = dormerAt(doc, roof, at, 'waiting')
    const face = faceOfDormer(planes, dormer)
    const shape = face && dormerShape(face, dormer)
    return shape && { dormer, shape, fits }
  }, [at, doc, roof, planes])
  return shown ? <DormerMesh dormer={shown.dormer} shape={shown.shape} roofId={roof.id} inert windowToo={false} look={shown.fits ? 'ghost' : 'invalid'} /> : null
}
