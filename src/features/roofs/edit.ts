// The one way a change to an existing roof reaches the document.
import { carryParapets, roofTopOnLevel } from '../../core/parapets'
import { useHouse } from '../../core/store'
import type { RoofShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { closingError } from './draft'
import { removedDormersMessage, withFittingDormers } from './dormers'
import { roofFacesOf } from './roofEdges'

const same = (a: RoofShape, b: RoofShape) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Replaces the roof `from` with `to` as one undo step. Nothing happens when they
 * are equal, or when the roof is no longer what the edit started from; a result
 * that cannot be a roof is refused with a toast.
 */
export function commitRoof(label: string, from: RoofShape, to: RoofShape): void {
  const current = useHouse.getState().doc.roofs[from.id]
  if (!current || !same(current, from) || same(from, to)) return
  const problem = closingError(to.nodes, to.style, to.bulges, to.smooth)
  if (problem) return useUI.getState().toast(problem)
  // v17: dormers the edit leaves without a face to stand on go in the same step (SPEC v17 rule 12).
  // R2: on the faces of the walls under it, as it is drawn (SPEC R2 rule P2).
  const { roof: fitted, removed } = withFittingDormers(to, roofFacesOf(useHouse.getState().doc, to))
  const before = roofTopOnLevel(useHouse.getState().doc, from)
  useHouse.getState().commit(label, (draft) => {
    draft.roofs[from.id] = structuredClone(fitted)
    // v20: a change of its base offset or thickness moves its parapets with its top (SPEC v20 rule 2).
    carryParapets(draft, from.id, before, from)
  })
  if (removed) useUI.getState().toast(removedDormersMessage(removed))
}

/** A shed with its high side on edge `edge` (SPEC v15 rule 13); edge 0 is left out, as a save does (absent = 0). */
export function withHighEdge(roof: RoofShape, edge: number): RoofShape {
  const rest = { ...roof }
  delete rest.highEdge
  return edge === 0 ? rest : { ...rest, highEdge: edge }
}

// v48: in restyle.ts, pure, so the follower settle (run by the store) can restyle a canopy too.
export { restyled } from './restyle'
