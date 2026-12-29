// What the bar and the height arrow change on a drawn floor or on several (SPEC v57 rules 9, 25 and 26), one step to undo.
import { GROUND_LEVEL_ID } from '../../core/constants'
import { editEach, given, itemOf, listOf, reasonOf, refusedText, type Given, type Ids } from '../../core/editEach'
import { DEFAULT_FINISH } from '../../core/finishes'
import { carryStanding } from '../../core/standing'
import { useHouse } from '../../core/store'
import type { FloorFinishKind, FloorShape, Id } from '../../core/types'
import { useUI } from '../../core/ui'

export const ONLY_GROUND_SINKS = 'Only a floor on the ground can lie lower than it'

/** A height for each, or by as much from each one's own. What stands on a platform goes with it (v13). */
export function editFloorHeight(ids: Ids, height: Given<number>): void {
  const { doc, commit } = useHouse.getState()
  const all = listOf(ids)
  const next = new Map<Id, number>()
  const refused = new Map<Id, string>()
  for (const id of all) {
    const own = itemOf(doc, 'floor', id)
    if (!own) continue
    const to = given(height, own.height)
    if (to < 0 && own.levelId !== GROUND_LEVEL_ID) refused.set(id, ONLY_GROUND_SINKS)
    else if (to !== own.height) next.set(id, to)
  }
  if (next.size > 0)
    commit('Floor height', (draft) => {
      for (const [id, to] of next) {
        const before = draft.floors[id].height
        draft.floors[id].height = to
        carryStanding(draft, id, before)
      }
    })
  if (refused.size > 0) useUI.getState().toast(refusedText([...refused.values()], all.length, reasonOf(refused, all)))
}

/** A picture: what the top wears, in that finish's own colour, and nothing else. */
export const setFloorFinish = (ids: Ids, kind: FloorFinishKind): void => void editEach('Change floor finish', 'floor', ids, (own) => ({ ...own, finish: DEFAULT_FINISH.floor(kind) }))

/** Where the arrow stands: the average of the outline's corners. */
export function floorCentre(floor: Pick<FloorShape, 'nodes'>): { x: number; z: number } {
  const n = floor.nodes.length
  return { x: floor.nodes.reduce((sum, p) => sum + p.x, 0) / n, z: floor.nodes.reduce((sum, p) => sum + p.z, 0) / n }
}
