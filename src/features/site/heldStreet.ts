// v57 (SPEC v57 rule 22): the street that is held, by the side of the lot it was clicked on. It stands beside the selection and is no
// selected thing: the bar asks here for what it shows, lets go of or takes away (bar/kinds/street).
import { create } from 'zustand'
import { useHouse } from '../../core/store'
import type { StreetSide, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { lotOf } from '../../core/lot'
import { roadAt } from './street'

export const useHeldStreet = create<{ side: StreetSide | null }>()(() => ({ side: null }))

export const letGoStreet = (): void => {
  if (useHeldStreet.getState().side) useHeldStreet.setState({ side: null })
}

/** The side held, as the house has its streets now; null for none, and once there is no street there any more. */
export function heldStreet(): StreetSide | null {
  const { side } = useHeldStreet.getState()
  return side && useHouse.getState().doc.site.context?.streets.includes(side) ? side : null
}

/** The street that lies under a point of the ground. */
export function streetUnder({ x, z }: Vec2): StreetSide | undefined {
  const { doc } = useHouse.getState()
  return doc.site.context?.streets.find((side) => {
    const { minX, maxX, minZ, maxZ } = roadAt(lotOf(doc), side)
    return x >= minX && x <= maxX && z >= minZ && z <= maxZ
  })
}

/** A click on a street. What was selected is let go first: whatever is selected anew would take the street away. */
export function takeStreet(side: StreetSide): void {
  useUI.getState().setSelection(null)
  useHeldStreet.setState({ side })
}

// Another selection, tool or house, and View mode, let it go through the bar (barStore); this is what only a street has.
useUI.subscribe((state, before) => {
  if (state.editing && !before.editing) letGoStreet()
})
useHouse.subscribe(({ doc }, before) => {
  if (doc !== before.doc && !heldStreet()) letGoStreet()
})
