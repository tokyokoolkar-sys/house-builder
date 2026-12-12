// v18: the furniture tool (SPEC v18 rule 4): with a kind picked in the catalogue, a click on the active level's floor
// places one at the click, as one commit. Mounted only while the tool is active.
import { currentLevel, useActiveLevel } from '../../core/levels'
import { clampToLot } from '../../core/snap'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import { useGroundPointer } from '../../scene/groundPointer'
import { newFurniture } from './furnitureKinds'
import { snapPlacement } from './furniturePlace'
import { pickFurniture, useFurnitureTool } from './furnitureToolStore'

/** A left click that travelled further than this was a camera drag, not a placement. */
const CLICK_SLOP_PX = 4

export function FurnitureTool() {
  const active = useActiveLevel()
  // Esc puts the picked kind down; with none picked it is the select tool's (nothing here).
  useToolKey('Escape', () => {
    if (!useFurnitureTool.getState().picked) return false
    pickFurniture(null)
    return true
  })
  useGroundPointer(active.base, {
    onClick: (point, event) => {
      const kind = useFurnitureTool.getState().picked
      if (!kind || event.delta > CLICK_SLOP_PX) return
      const levelId = currentLevel().id
      const { doc } = useHouse.getState()
      const placed = snapPlacement(doc, levelId, kind, clampToLot(point), 0)
      const piece = newFurniture(kind, clampToLot(placed.at), levelId, placed.rotationDeg)
      useHouse.getState().commit('Place furniture', (draft) => void (draft.furniture[piece.id] = piece))
    },
  })
  return null
}
