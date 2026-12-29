// v57 (SPEC v57 rule 19): what More has of drawn floors. Their sizes are at their handles, their finishes in the bar.
import { useMemo } from 'react'
import { useHouse } from '../../core/store'
import { followerOfSelection } from '../follow/group'
import { RailingOnFreeEdges } from '../railings/RailingOnFreeEdges'
import { CornersMore } from './CornersMore'
import { everyOf, type Which } from './kinds/record'

export function FloorMore(which: Which) {
  const doc = useHouse((s) => s.doc)
  const { id, ids } = which
  const [floors, all] = useMemo(() => {
    const own = everyOf({ id, ids }).filter((one) => Object.hasOwn(doc.floors, one))
    return [own.map((one) => doc.floors[one]), own] as const
  }, [doc, id, ids])
  if (floors.length === 0) return null
  return (
    <>
      {/* The outline of one that follows is its source's (SPEC v48 rule 5). */}
      <CornersMore kind="floor" parts={floors.filter((one) => !followerOfSelection(doc, { kind: 'floor', id: one.id }))} />
      <RailingOnFreeEdges kind="floor" ids={all} />
    </>
  )
}
