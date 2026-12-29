// v57 (SPEC v57 rule 18): the dormer that is held. It stands beside the selection and is no new kind of selected thing: its roof stays
// selected, and the bar asks here for what it shows, lets go of or deletes (bar/kinds/dormer).
import { create } from 'zustand'
import { useHouse } from '../../core/store'
import type { Dormer, HouseDoc, Id, RoofShape } from '../../core/types'
import { useUI } from '../../core/ui'

interface Held {
  roofId: Id
  dormerId: Id
}

export const useHeldDormer = create<{ held: Held | null }>()(() => ({ held: null }))

export const letGoDormer = (): void => {
  if (useHeldDormer.getState().held) useHeldDormer.setState({ held: null })
}

const dormerIn = (doc: HouseDoc, { roofId, dormerId }: Held): Dormer | undefined => doc.roofs[roofId]?.dormers?.find(({ id }) => id === dormerId)

/** The one held and its roof, as the house has them now; null for none, and once the house has it no more. */
export function heldDormer(): { roof: RoofShape; dormer: Dormer } | null {
  const { held } = useHeldDormer.getState()
  const { doc } = useHouse.getState()
  const dormer = held && dormerIn(doc, held)
  return dormer ? { roof: doc.roofs[held.roofId], dormer } : null
}

/** A click on a dormer of the roof that is selected alone takes it. In Edit mode the click is the roof's, whose points are shown. */
export function takeDormer(roofId: Id, dormerId: Id): boolean {
  const { selection, editing } = useUI.getState()
  if (editing || selection?.kind !== 'roof' || selection.id !== roofId) return false
  useHeldDormer.setState({ held: { roofId, dormerId } })
  return true
}

// Another selection, tool or house, and View mode, let it go through the bar (barStore); this is what only a dormer has.
useUI.subscribe((state, before) => {
  if (state.editing && !before.editing) letGoDormer()
})
useHouse.subscribe(({ doc }, before) => {
  if (doc === before.doc) return
  const { held } = useHeldDormer.getState()
  if (held && !dormerIn(doc, held)) letGoDormer()
})
