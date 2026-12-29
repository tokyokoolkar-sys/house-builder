// v55 (SPEC v55 rules 36 to 40): what of the bar and the strip is open. Only the store: what opens and closes these is in barStore,
// so that the table of kinds may use this without a circle.
import { create } from 'zustand'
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
  /** what was changed last, for a screen reader: said again only when `count` moves on */
  said: { words: string; count: number }
}

export const useBar = create<BarState>()(() => ({ menu: null, strip: null, more: false, said: { words: '', count: 0 } }))

export const setMenu = (menu: string | null): void => useBar.setState({ menu })
export const setMore = (more: boolean): void => useBar.setState({ menu: null, more })
export const closeStrip = (): void => useBar.setState({ strip: null })
export const say = (words: string): void => useBar.setState(({ said }) => ({ said: { words, count: said.count + 1 } }))
