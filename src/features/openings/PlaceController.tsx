// The placement tool over bare wall: a ghost follows the cursor, and a click places an opening.
// Openings report the same pointer through placeOpening.ts. Mounted only while the tool is active.
import { useToolKey } from '../../core/toolKeys'
import { useUI } from '../../core/ui'
import { useWallPointer } from '../walls'
import { hoverOpeningAt, placeOpeningAt } from './placeOpening'
import { useOpeningGhost } from './ghostStore'

export function PlaceController() {
  useWallPointer(true, {
    onMove: (hit) => (hit ? hoverOpeningAt(hit.wallId, hit.along) : useOpeningGhost.getState().hide()),
    onClick: (hit) => placeOpeningAt(hit.wallId, hit.along),
  })

  useToolKey('R', () => {
    useUI.getState().toggleOpeningFlip()
    return true
  })

  return null
}
