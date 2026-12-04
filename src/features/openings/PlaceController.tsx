// The placement tool: a ghost follows the cursor along walls, and a click places an opening.
// Mounted only while the tool is active.
import { useToolKey } from '../../core/toolKeys'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { useWallPointer, wallLength } from '../walls'
import { useOpeningGhost } from './ghostStore'
import { isValidPlacement, OPENING_LABELS, snapOffset } from './placement'

export function PlaceController() {
  useWallPointer(true, {
    onMove: (hit) => {
      const ghost = useOpeningGhost.getState()
      if (!hit) return ghost.hide()
      const wall = useHouse.getState().doc.walls[hit.wallId]
      if (!wall) return ghost.hide()
      ghost.show({ wallId: hit.wallId, offset: snapOffset(hit.along, wallLength(wall)), movingId: null })
    },
    onClick: (hit) => {
      const { doc, commit } = useHouse.getState()
      const { openingKind, openingFlip } = useUI.getState()
      const wall = doc.walls[hit.wallId]
      if (!wall) return
      // The ghost shows red where this would be invalid, and a click there does nothing.
      const offset = snapOffset(hit.along, wallLength(wall))
      if (!isValidPlacement(doc, hit.wallId, openingKind, offset)) return
      const id = crypto.randomUUID()
      commit(`Place ${OPENING_LABELS[openingKind].toLowerCase()}`, (draft) => {
        draft.openings[id] = { id, wallId: hit.wallId, kind: openingKind, offset, flip: openingFlip }
      })
    },
  })

  useToolKey('R', () => {
    useUI.getState().toggleOpeningFlip()
    return true
  })

  return null
}
