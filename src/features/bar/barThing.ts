// v55 (SPEC v55 rule 36): the one thing the bar belongs to.
import { useMemo } from 'react'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, Selection } from '../../core/types'
import { useUI } from '../../core/ui'
import { followerGroup } from '../follow/group'

export type BarKind = 'stair' | 'railing' | 'void'

export interface BarThing {
  kind: BarKind
  /** the thing's, or the first of the parts that follow another together: they share what can be set */
  id: Id
  /** how many parts it is */
  count: number
}

export const BAR_NAMES: Record<BarKind, string> = { stair: 'Stair', railing: 'Railing', void: 'Opening' }

export const isBarKind = (kind: string | undefined): kind is BarKind => kind !== undefined && Object.hasOwn(BAR_NAMES, kind)

/** One stair, railing or opening, or a follower's railings together; null for anything else, which keeps its card. */
export function barThingOf(doc: HouseDoc, selection: Selection | null, selected: readonly Selection[]): BarThing | null {
  if (selection) return isBarKind(selection.kind) ? { kind: selection.kind, id: selection.id, count: 1 } : null
  const kind = selected.length > 1 ? followerGroup(doc, selected) : null
  return kind && isBarKind(kind) ? { kind, id: selected[0].id, count: selected.length } : null
}

/** What has the bar now: something selected, under the select tool, outside View mode. */
export function barThing(): BarThing | null {
  const { tool, viewing, selection, selected } = useUI.getState()
  return tool === 'select' && !viewing ? barThingOf(useHouse.getState().doc, selection, selected) : null
}

/** The same, for a component. */
export function useBarThing(): BarThing | null {
  const doc = useHouse((s) => s.doc)
  const on = useUI((s) => s.tool === 'select' && s.viewing === null)
  const selection = useUI((s) => s.selection)
  const selected = useUI((s) => s.selected)
  return useMemo(() => (on ? barThingOf(doc, selection, selected) : null), [doc, on, selection, selected])
}
