// The bulldozer (SPEC v6 Q16): clears every level in one commit.
import { GROUND_LEVEL_ID, WALL_HEIGHT } from './constants'
import { emptyDoc } from './doc'
import { useHouse } from './store'
import type { HouseDoc } from './types'
import { useUI } from './ui'

/** Nothing built: no walls, openings, floors, roofs, columns, stairs, voids or rooms, and only the ground at its default height. */
export function isLotEmpty(doc: HouseDoc): boolean {
  const [ground] = doc.levels
  return (
    doc.levels.length === 1 &&
    ground.id === GROUND_LEVEL_ID &&
    ground.height === WALL_HEIGHT &&
    [doc.walls, doc.openings, doc.floors, doc.roofs, doc.columns, doc.stairs, doc.voids, doc.rooms].every(
      (items) => Object.keys(items).length === 0,
    )
  )
}

/**
 * One commit, "Clear the lot": the doc becomes an empty lot (only the ground, 3 m), keeping the colours
 * the user has made. The active level goes back to the ground and the selection is dropped; the camera is not touched.
 * Does nothing on an empty lot, so there is never an empty undo step. True when it cleared.
 */
export function clearLot(): boolean {
  const { doc, commit } = useHouse.getState()
  if (isLotEmpty(doc)) return false
  commit('Clear the lot', (draft) => {
    Object.assign(draft, emptyDoc(), { customColors: draft.customColors })
  })
  const ui = useUI.getState()
  ui.setActiveLevel(GROUND_LEVEL_ID)
  ui.setSelection(null)
  return true
}
