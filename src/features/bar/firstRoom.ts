// v57 (SPEC v57 rule 38): an empty lot has Room in the hand, and Room says then what to do (kinds/room). Asked at the first start, for each
// project that is opened and after Clear the lot, and not whenever the lot is empty: one who puts Room down there wants the empty hand.
import { isLotEmpty } from '../../core/bulldoze'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { emptyHand, takePart, useBar } from './barStore'

export function startOnEmptyLot(): void {
  if (useUI.getState().viewing !== null) return
  if (isLotEmpty(useHouse.getState().doc)) takePart('room')
  // Nobody took it up for the house that is there now.
  else if (useBar.getState().part === 'room') emptyHand()
}
