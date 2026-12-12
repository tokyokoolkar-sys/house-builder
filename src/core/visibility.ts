// Hide and lock (SPEC v14 rule 2). A hidden object is not drawn; a locked one is drawn and still answers the pointer,
// but never becomes the selection. Both are flags on the stored object; what else follows them is worked out here:
// a repeat's members and copies follow the repeat, a copy follows its member, an opening and an attached shape follow
// their wall. Hidden objects still count for everything else (joins, rooms, slabs, cuts): only drawing asks.
import { houseView, useView } from './view'
import { useHouse } from './store'
import type { FreeShape, HouseDoc, Id, Opening, Repeat, Selection } from './types'
import { setSelectableFilter, useUI } from './ui'
import { virtualOf } from './virtual'

/** The kinds that can be hidden or locked, besides repeats; the same names as a repeat's members. */
export type VisKind = 'wall' | 'opening' | 'floor' | 'void' | 'roof' | 'column' | 'stair' | 'shape'
type Flag = 'hidden' | 'locked'
interface Flagged {
  id: Id
  hidden?: true
  locked?: true
}

/** Each repeat's members by `kind:id`, found once per repeats record. */
const memberships = new WeakMap<HouseDoc['repeats'], Map<string, Repeat>>()

/** The repeat a stored object is a member of, if any. */
function repeatOf(doc: HouseDoc, kind: VisKind, id: Id): Repeat | undefined {
  let members = memberships.get(doc.repeats)
  if (!members) {
    members = new Map()
    for (const repeat of Object.values(doc.repeats)) for (const member of repeat.members) members.set(`${member.kind}:${member.id}`, repeat)
    memberships.set(doc.repeats, members)
  }
  return members.get(`${kind}:${id}`)
}

const things = (doc: HouseDoc, kind: VisKind) => doc[`${kind}s`] as Record<Id, Flagged>

function flagged(doc: HouseDoc, kind: VisKind, thing: Flagged, flag: Flag): boolean {
  // A repeat's copy answers as its member, and its repeat.
  const copy = virtualOf(thing.id)
  if (copy) {
    if (doc.repeats[copy.repeatId]?.[flag]) return true
    const member = Object.hasOwn(things(doc, kind), copy.memberId) ? things(doc, kind)[copy.memberId] : undefined
    if (member) return flagged(doc, kind, member, flag)
  }
  if (thing[flag] === true) return true
  if (!copy && repeatOf(doc, kind, thing.id)?.[flag]) return true
  // An opening, and a shape attached to a wall, follow that wall.
  const wallId = kind === 'opening' ? (thing as Opening).wallId : kind === 'shape' ? (thing as FreeShape).attach?.wallId : undefined
  const wall = wallId !== undefined && Object.hasOwn(doc.walls, wallId) ? doc.walls[wallId] : undefined
  return wall ? flagged(doc, 'wall', wall, flag) : false
}

/** Whether this object is not drawn: hidden itself, or through its repeat, its member (a copy) or its wall. */
export const isHidden = (doc: HouseDoc, kind: VisKind, thing: Flagged): boolean => flagged(doc, kind, thing, 'hidden')

/** Whether this object can never be selected: locked itself, or through its repeat, its member or its wall. */
export const isLocked = (doc: HouseDoc, kind: VisKind, thing: Flagged): boolean => flagged(doc, kind, thing, 'locked')

/** For a mesh layer: whether this object (stored or a copy, from the house as shown) draws nothing. */
export const useIsHidden = (kind: VisKind, thing: Flagged): boolean => useView((view) => isHidden(view, kind, thing))

/** Whether a selection names something with the flag: a repeat by its own, anything else as isHidden / isLocked. */
function selectionFlag(doc: HouseDoc, one: Selection, flag: Flag): boolean {
  if (one.kind === 'room') return false
  if (one.kind === 'repeat') return doc.repeats[one.id]?.[flag] === true
  const view = houseView(doc)
  const shown = things(view, one.kind)
  if (Object.hasOwn(shown, one.id)) return flagged(view, one.kind, shown[one.id], flag)
  // Column and shape copies are drawn instanced and are not in the view: they answer as their member.
  const copy = virtualOf(one.id)
  if (!copy) return false
  if (doc.repeats[copy.repeatId]?.[flag]) return true
  const member = things(doc, one.kind)[copy.memberId]
  return member ? flagged(doc, one.kind, member, flag) : false
}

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

function setFlag(selections: readonly Selection[], flag: Flag, on: boolean): void {
  const { doc, commit } = useHouse.getState()
  const targets = selections.flatMap((one) => targetOf(doc, one) ?? [])
  if (targets.length === 0) return
  commit(LABELS[flag][on ? 0 : 1], (draft) => {
    for (const { kind, id } of targets) {
      const thing = (kind === 'repeat' ? draft.repeats : things(draft, kind))[id] as Flagged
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
export const setHidden = (selections: readonly Selection[], on: boolean): void => setFlag(selections, 'hidden', on)

/** One commit, "Lock" (or "Unlock"), on every selected object; locking drops them from the selection. */
export const setLocked = (selections: readonly Selection[], on: boolean): void => setFlag(selections, 'locked', on)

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

/** Whether this selection names a hidden object (the same reading toggleHidden makes). */
export const selectionHidden = (one: Selection): boolean => selectionFlag(useHouse.getState().doc, one, 'hidden')

/** Whether this selection names a locked object: one that can never be selected. */
export const selectionLocked = (one: Selection): boolean => selectionFlag(useHouse.getState().doc, one, 'locked')

// Registered as this module loads: useUI cannot read the house itself (the store imports it).
setSelectableFilter((one) => !selectionLocked(one))
