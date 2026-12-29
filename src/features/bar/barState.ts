// v55 (SPEC v55 rules 36 to 40): what of the bar and the strip is open. Only the store: what opens and closes these is in barStore,
// so that the table of kinds may use this without a circle.
import { create } from 'zustand'
import type { Id } from '../../core/types'
import type { ThingKind } from './kinds/record'
import type { PartId } from './kinds/row'

export type Strip =
  /** pictures for the next one of a part of the row */
  | { mode: 'new'; kind: PartId }
  /** pictures for what is selected */
  | { mode: 'change'; kind: ThingKind }

interface BarState {
  /** the one list or picker open: a list of the kind's own, or the picker of one of its colours */
  menu: string | null
  strip: Strip | null
  /** the card with the rest of what can be set */
  more: boolean
  /** v57 (SPEC v57 rule 21): what the wide panel at the right is open on, by the kind's own name for it; null while it is closed */
  wide: string | null
  /** v57 (SPEC v57 rules 2 and 4): the name of the row in the hand, which says more than the tool; null exactly while the hand is empty */
  part: PartId | null
  /** v57 (SPEC v57 rule 11): the small button lit in the strip's head, of a part that has some */
  choice: string | null
  /** v57 (SPEC v57 rule 19): the side one sees of each thing in the bar whose colours go by that */
  sides: Readonly<Record<Id, string>>
  /** what was changed last, for a screen reader: said again only when `count` moves on */
  said: { words: string; count: number }
}

export const useBar = create<BarState>()(() => ({ menu: null, strip: null, more: false, wide: null, part: null, choice: null, sides: {}, said: { words: '', count: 0 } }))

export const setMenu = (menu: string | null): void => useBar.setState({ menu })
export const setMore = (more: boolean): void => useBar.setState({ menu: null, more })
/** The strip would stand under it, so the one closes the other. */
export const setWide = (wide: string | null): void => useBar.setState(({ strip }) => ({ menu: null, wide, strip: wide === null ? strip : null }))
/** With what its head has open, which would come back open with it. */
export const closeStrip = (): void => useBar.setState({ strip: null, menu: null })
export const choose = (choice: string): void => useBar.setState({ choice })
export const say = (words: string): void => useBar.setState(({ said }) => ({ said: { words, count: said.count + 1 } }))
