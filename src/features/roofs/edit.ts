// The one way a change to existing roofs reaches the document.
import { itemOf, listOf, reasonOf, refusedText, type Ids } from '../../core/editEach'
import { carryParapets, roofTopOnLevel } from '../../core/parapets'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, RoofShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { closingError } from './draft'
import { removedDormersMessage, withFittingDormers } from './dormers'
import { roofFacesOf } from './roofEdges'

const same = (a: RoofShape, b: RoofShape) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Changes each roof as `edit` says: it gives the roof as it would be, or why that cannot be. All in one step to undo, none when
 * nothing changes; one that cannot be that roof stays as it was, and one toast says why. `also` is done in the same step, whether a
 * roof changes by itself or not.
 */
export function editRoofs(label: string, ids: Ids, edit: (roof: RoofShape) => RoofShape | string, also?: (draft: HouseDoc) => void): void {
  const all = listOf(ids)
  const { doc, commit } = useHouse.getState()
  const changed: { from: RoofShape; to: RoofShape; top: number }[] = []
  const refused = new Map<Id, string>()
  let removed = 0
  for (const id of all) {
    const from = itemOf(doc, 'roof', id)
    if (!from) continue
    const to = edit(from)
    if (typeof to !== 'string' && same(from, to)) continue
    const problem = typeof to === 'string' ? to : closingError(to.nodes, to.style, to.bulges, to.smooth)
    if (typeof to === 'string' || problem) {
      refused.set(id, problem!)
      continue
    }
    // v17: dormers the edit leaves without a face to stand on go in the same step (SPEC v17 rule 12).
    // R2: on the faces of the walls under it, as it is drawn (SPEC R2 rule P2).
    const fitted = withFittingDormers(to, roofFacesOf(doc, to))
    removed += fitted.removed
    changed.push({ from, to: fitted.roof, top: roofTopOnLevel(doc, from) })
  }
  if (changed.length > 0 || also)
    commit(label, (draft) => {
      for (const { from, to, top } of changed) {
        draft.roofs[from.id] = structuredClone(to)
        // v20: a change of its base offset or thickness moves its parapets with its top (SPEC v20 rule 2).
        carryParapets(draft, from.id, top, from)
      }
      also?.(draft)
    })
  const { toast } = useUI.getState()
  if (refused.size > 0) toast(refusedText([...refused.values()], all.length, reasonOf(refused, all)))
  if (removed) toast(removedDormersMessage(removed))
}

/** Replaces these roofs as one step to undo; nothing happens when one of them is no longer what the edit started from. */
export function commitRoofs(label: string, changes: readonly { from: RoofShape; to: RoofShape }[]): void {
  const { roofs } = useHouse.getState().doc
  if (changes.some(({ from }) => !roofs[from.id] || !same(roofs[from.id], from))) return
  const next = new Map(changes.map(({ from, to }) => [from.id, to]))
  editRoofs(label, [...next.keys()], ({ id }) => next.get(id)!)
}

export const commitRoof = (label: string, from: RoofShape, to: RoofShape): void => commitRoofs(label, [{ from, to }])

/** A shed with its high side on edge `edge` (SPEC v15 rule 13); edge 0 is left out, as a save does (absent = 0). */
export function withHighEdge(roof: RoofShape, edge: number): RoofShape {
  const rest = { ...roof }
  delete rest.highEdge
  return edge === 0 ? rest : { ...rest, highEdge: edge }
}

// v48: in restyle.ts, pure, so the follower settle (run by the store) can restyle a canopy too.
export { restyled } from './restyle'
