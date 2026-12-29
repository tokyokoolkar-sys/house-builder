// v55 (SPEC v55 rule 36): what the bar belongs to: one thing, or (SPEC v57 rule 24) several.
import { useMemo } from 'react'
import { useHouse } from '../../core/store'
import type { HouseDoc, Selection } from '../../core/types'
import { useUI } from '../../core/ui'
import { followerGroup } from '../follow/group'
import { heldNow, useHeld, type Held } from './held'
import { thingRecord } from './kinds'
import { everyOf, type Nouns, type ThingKind, type Which } from './kinds/record'

/** `id`: the thing's, or the first of the parts that follow another together: they share what can be set. */
export interface BarThing extends Which {
  kind: ThingKind
  /** how many parts it is */
  count: number
}

/** One of a kind with a record, a follower's parts together, or several of whatever kinds; null for one alone without a record, which keeps its card. */
export function barThingOf(doc: HouseDoc, selection: Selection | null, selected: readonly Selection[]): BarThing | null {
  if (selection) return thingRecord(selection.kind) ? { kind: selection.kind, id: selection.id, count: 1 } : null
  if (selected.length < 2) return null
  const count = selected.length
  const follower = followerGroup(doc, selected)
  if (follower) return thingRecord(follower) ? { kind: follower, id: selected[0].id, count } : null
  const { kind, id } = selected[count - 1]
  const alike = thingRecord(kind) !== undefined && selected.every((one) => one.kind === kind)
  return { kind: alike ? kind : 'several', id, count, ids: selected.map((one) => one.id) }
}

const nounsOf = (doc: HouseDoc, thing: BarThing): Nouns => thingRecord(thing.kind)!.nouns(doc, everyOf(thing))

/** Its name: "Stair", "Railing · 3" for the parts that follow one thing, "3 stairs" for several. */
export function nameOfThing(doc: HouseDoc, thing: BarThing): string {
  const { one, many } = nounsOf(doc, thing)
  if (thing.ids) return `${thing.count} ${many}`
  const name = one.charAt(0).toUpperCase() + one.slice(1)
  return thing.count > 1 ? `${name} · ${thing.count}` : name
}

/** The same inside a sentence: "this stair", "these 3 stairs". */
export function thisThing(doc: HouseDoc, thing: BarThing): string {
  const { one, many } = nounsOf(doc, thing)
  return thing.ids ? `these ${thing.count} ${many}` : `this ${one}`
}

/** What is held goes before what is selected (HeldRecord). */
const ofHeld = (held: Held | null): BarThing | null => held && { ...held, count: 1 }

/** What has the bar now: something held or selected, under the select tool, outside View mode. */
export function barThing(): BarThing | null {
  const { tool, viewing, selection, selected } = useUI.getState()
  return tool === 'select' && !viewing ? (ofHeld(heldNow()) ?? barThingOf(useHouse.getState().doc, selection, selected)) : null
}

/** The same, for a component. */
export function useBarThing(): BarThing | null {
  const doc = useHouse((s) => s.doc)
  const on = useUI((s) => s.tool === 'select' && s.viewing === null)
  const selection = useUI((s) => s.selection)
  const selected = useUI((s) => s.selected)
  const held = useHeld()
  return useMemo(() => (on ? (ofHeld(held) ?? barThingOf(doc, selection, selected)) : null), [doc, on, held, selection, selected])
}
