// Hide and lock (SPEC v14 rule 2). A hidden object is not drawn; a locked one is drawn and still answers the pointer,
// but never becomes the selection. The flags and what follows them are read in lockFlags.ts (no store, so the store can
// use them); this file holds the commits, the keys' and cards' actions, the list, and the selection filter.
import { useView } from './view'
import { useHouse } from './store'
import { bucket, isHidden, isLocked, KINDS, levelOf, repeatOf, selectableIn, selectionFlag, things, type Flag, type Flagged, type VisKind } from './lockFlags'
import { isGlassDoor } from '../features/openings/limit'
import { storeyName } from './levels'
import type { FreeShape, HouseDoc, Id, Opening, Selection } from './types'
import { setSelectableFilter, useUI } from './ui'
import { virtualOf } from './virtual'

export { isHidden, isLocked, lockedIn, lockedLot, selectableIn } from './lockFlags'
export type { VisKind } from './lockFlags'

/** For a mesh layer: whether this object (stored or a copy, from the house as shown) draws nothing. */
export const useIsHidden = (kind: VisKind, thing: Flagged): boolean => useView((view) => isHidden(view, kind, thing))

/** The stored object a selection sets the flag on: a repeat for its copies and members (Q21), else the object itself. */
type Target = { kind: VisKind | 'repeat'; id: Id }
function targetOf(doc: HouseDoc, one: Selection): Target | null {
  if (one.kind === 'room') return null
  if (one.kind === 'repeat') return Object.hasOwn(doc.repeats, one.id) ? one : null
  const copy = virtualOf(one.id)
  if (copy) return Object.hasOwn(doc.repeats, copy.repeatId) ? { kind: 'repeat', id: copy.repeatId } : null
  const repeat = repeatOf(doc, one.kind, one.id)
  if (repeat) return { kind: 'repeat', id: repeat.id }
  return Object.hasOwn(things(doc, one.kind), one.id) ? { kind: one.kind, id: one.id } : null
}

const LABELS: Record<Flag, [on: string, off: string]> = { hidden: ['Hide', 'Show'], locked: ['Lock', 'Unlock'] }

function setFlag(selections: readonly Selection[], flag: Flag, on: boolean, label: string = LABELS[flag][on ? 0 : 1]): void {
  const { doc, commit } = useHouse.getState()
  const targets = selections.flatMap((one) => targetOf(doc, one) ?? [])
  if (targets.length === 0) return
  commit(label, (draft) => {
    for (const { kind, id } of targets) {
      const thing = bucket(draft, kind)[id]
      if (on) thing[flag] = true
      else delete thing[flag]
    }
  })
  if (!on) return
  // Hiding or locking lets go of what it hid or locked (rule 13).
  const gone = (one: Selection) => selections.some((s) => s.kind === one.kind && s.id === one.id)
  const ui = useUI.getState()
  const kept = ui.selected.filter((one) => !gone(one))
  if (kept.length !== ui.selected.length) useUI.setState({ selected: kept, selection: kept.length === 1 ? kept[0] : null })
}

/** One commit, "Hide" (or "Show" when `on` is false), on every selected object; hiding drops them from the selection. */
export const setHidden = (selections: readonly Selection[], on: boolean, label?: string): void => setFlag(selections, 'hidden', on, label)

/** One commit, "Lock" (or "Unlock"), on every selected object; locking drops them from the selection. */
export const setLocked = (selections: readonly Selection[], on: boolean, label?: string): void => setFlag(selections, 'locked', on, label)

function toggleFlag(flag: Flag): void {
  const { doc } = useHouse.getState()
  // Rooms have nothing to hide or lock.
  const selected = useUI.getState().selected.filter((one) => one.kind !== 'room')
  if (selected.length === 0) return
  setFlag(selected, flag, !selected.every((one) => selectionFlag(doc, one, flag)))
}

/** H: hides the selection, or shows it when all of it is already hidden. */
export const toggleHidden = (): void => toggleFlag('hidden')

/** L: locks the selection, or unlocks it when all of it is already locked. */
export const toggleLocked = (): void => toggleFlag('locked')

/** For a handle or arrow layer: whether the object it would handle is hidden or locked. Such an object draws no handles and offers no drag. */
export const useIsUnhandled = (kind: VisKind, thing: Flagged | undefined): boolean => useView((view) => thing !== undefined && isUnhandled(view, kind, thing))

const isUnhandled = (doc: HouseDoc, kind: VisKind, thing: Flagged): boolean => isHidden(doc, kind, thing) || isLocked(doc, kind, thing) || isFollowing(thing)

/** v57 (SPEC v57 rule 26): the same for several that a handle changes together: one that cannot go leaves none of them any. */
export const useAnyUnhandled = (kind: VisKind, things: readonly Flagged[]): boolean => useView((view) => things.some((thing) => isUnhandled(view, kind, thing)))

/** Any of them hidden or locked, whatever they follow: v49's linked roofs keep the handles that leave their outline alone. */
export const useAnyShut = (kind: VisKind, things: readonly Flagged[]): boolean => useView((view) => things.some((thing) => isHidden(view, kind, thing) || isLocked(view, kind, thing)))

/** v48 (SPEC v48 rule 6): a linked follower's part, whose shape and place are its source's: no handles, arrows or drag. */
export const isFollowing = (thing: object): boolean => 'follower' in thing && thing.follower !== undefined

/** Whether this selection names a hidden object (the same reading toggleHidden makes). */
export const selectionHidden = (one: Selection): boolean => selectionFlag(useHouse.getState().doc, one, 'hidden')

/** Whether this selection names a locked object: one that can never be selected. */
export const selectionLocked = (one: Selection): boolean => selectionFlag(useHouse.getState().doc, one, 'locked')

/** One line of the Hidden and locked list (SPEC v14 rule 15). */
export interface Listed {
  selection: Selection
  /** e.g. "Window · Ground" */
  label: string
  hidden: boolean
  locked: boolean
}

/** What a stored object is called in the list: a window or a door, a solid or a cut, else its kind. */
function nameOf(doc: HouseDoc, kind: VisKind, thing: Flagged): string {
  if (kind === 'opening') {
    const fill = (thing as Opening).fill
    return fill === 'glass' && !isGlassDoor(doc, thing as Opening) ? 'Window' : fill === 'none' ? 'Opening' : 'Door'
  }
  if (kind === 'shape') return (thing as FreeShape).mode === 'solid' ? 'Solid' : 'Cut'
  return { wall: 'Wall', floor: 'Floor', void: 'Hole', roof: 'Roof', column: 'Column', stair: 'Stair', railing: 'Railing', furniture: 'Furniture' }[kind]
}

/**
 * The stored objects and repeats that are hidden or locked themselves, by level and then kind. A repeat's members
 * and copies are not listed: the repeat is, once.
 */
export function listFlagged(doc: HouseDoc): Listed[] {
  const found: { row: Listed; level: number; kind: number }[] = []
  const add = (selection: Selection, thing: Flagged, name: string, levelId: Id | undefined, kind: number) => {
    const hidden = thing.hidden === true
    const locked = thing.locked === true
    if (!hidden && !locked) return
    const index = levelId === undefined ? -1 : doc.levels.findIndex((level) => level.id === levelId)
    // The level's name as levels.ts gives it (not imported: levels.ts reads the store when it loads).
    const label = index >= 0 ? name + ' · ' + storeyName(index) : name
    found.push({ row: { selection, label, hidden, locked }, level: index < 0 ? Infinity : index, kind })
  }
  KINDS.forEach((kind, order) => {
    for (const thing of Object.values(things(doc, kind))) add({ kind, id: thing.id }, thing, nameOf(doc, kind, thing), levelOf(doc, kind, thing), order)
  })
  for (const repeat of Object.values(doc.repeats)) {
    let levelId: Id | undefined
    for (const member of repeat.members) {
      const thing = things(doc, member.kind)[member.id]
      levelId = thing ? levelOf(doc, member.kind, thing) : undefined
      if (levelId !== undefined) break
    }
    add({ kind: 'repeat', id: repeat.id }, repeat, 'Repeat', levelId, KINDS.length)
  }
  return found.sort((a, b) => a.level - b.level || a.kind - b.kind).map(({ row }) => row)
}

/**
 * One commit, labelled (Show all, Unlock all, Show, Unlock), that clears a flag on the stored objects and repeats
 * named. Unlike setHidden and setLocked it does not go through a selection, so a member keeps its own flag.
 */
export function clearFlags(entries: readonly Selection[], flag: Flag, label: string): void {
  const { doc, commit } = useHouse.getState()
  const stored = entries.flatMap((one): Target[] => (one.kind !== 'room' && bucket(doc, one.kind)[one.id]?.[flag] === true ? [{ kind: one.kind, id: one.id }] : []))
  if (stored.length === 0) return
  commit(label, (draft) => {
    for (const { kind, id } of stored) delete bucket(draft, kind)[id][flag]
  })
}

// Registered as this module loads: useUI cannot read the house itself (the store imports it).
setSelectableFilter((one) => selectableIn(useHouse.getState().doc, one))
