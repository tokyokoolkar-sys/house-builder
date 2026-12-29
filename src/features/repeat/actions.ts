// What the card row's Repeat button and the repeat card do (SPEC v12 rules 1, 3), apart from the buttons.
import { carrierOf } from '../../core/carrier'
import { copiedJoins, extractGroup, insertClip, IDENTITY, withJoin, type Clip } from '../../core/group'
import { clipPoints } from '../../core/groupActions'
import { listOf, reasonOf, refusedText, type Ids } from '../../core/editEach'
import { useHouse } from '../../core/store'
import type { Column, FreeShape, HouseDoc, Id, Opening, Repeat, RepeatMember, Selection, Step3 } from '../../core/types'
import { useUI } from '../../core/ui'
import { virtualId, virtualOf } from '../../core/virtual'
import { isAttached, type Attached } from '../shapes/attach'
import { BREAK_APART_MAX, countLimit, objectsPerCell, SPACING_DEFAULT_MIN, SPACING_MAX, copyCells } from './caps'
import { expandRepeats, instancedCopies, raisedColumnBase } from './expand'
import { putBase } from '../../core/standing'
import { isLocked, type VisKind } from '../../core/visibility'
import { ALREADY } from '../walls/place'
import { memberSelections, repeatOf } from './members'
import { recordsOf } from '../../core/collections'

/** v14 rule 20: a repeat's copies all stand straight above the member (no step across the plan). */
const straightUp = (repeat: Repeat) => [repeat.along, repeat.across].every((step) => !step || (step.x === 0 && step.z === 0))
/** v14 rule 20: why Break apart stays refused when the copies would stand inside the wall they repeat. */
export const STACKED_COPIES = 'These copies stand inside the wall they repeat'

/** A new repeat's count (SPEC v12 rule 1). */
export const REPEAT_COUNT_DEFAULT = 3

/** Why the selection cannot be made a repeat, or null when it can (SPEC v12 rule 1). */
export function repeatProblem(doc: HouseDoc, selected: readonly Selection[]): string | null {
  if (selected.length === 0) return 'Select something to repeat'
  if (selected.some((one) => one.kind === 'room')) return "A room can't be repeated: repeat its walls"
  if (selected.some((one) => one.kind === 'shape' && doc.shapes[one.id]?.mode === 'cut')) return "A cut shape can't be repeated"
  if (selected.some((one) => one.kind === 'repeat' || repeatOf(doc, one) !== null)) return 'Already in a repeat'
  return null
}

/** The members a selection makes: a wall brings its openings, a wall, floor or roof the shapes on it, so those are not members of their own. */
export function membersOf(doc: HouseDoc, selected: readonly Selection[]): RepeatMember[] {
  const picked = new Set(selected.map(({ kind, id }) => `${kind}:${id}`))
  const members: RepeatMember[] = []
  for (const one of selected) {
    if (one.kind === 'room' || one.kind === 'repeat') continue
    if (!Object.hasOwn(recordsOf(doc, one.kind), one.id)) continue
    if (one.kind === 'opening' && picked.has(`wall:${doc.openings[one.id].wallId}`)) continue
    const on = one.kind === 'shape' ? carrierOf(doc.shapes[one.id]) : null
    if (on && picked.has(`${on.kind}:${on.id}`)) continue
    if (!members.some((m) => m.kind === one.kind && m.id === one.id)) members.push({ kind: one.kind, id: one.id })
  }
  return members
}

const tidy = (v: number) => Math.round(v * 100) / 100

/** A new repeat's spacing: the selection's plan width along x (a lone opening's own width), at least 0.5 m. */
export function defaultSpacing(doc: HouseDoc, members: readonly RepeatMember[]): number {
  let width = 0
  if (members.every((m) => m.kind === 'opening')) width = Math.max(...members.map((m) => doc.openings[m.id].width))
  else {
    const xs = clipPoints(extractGroup(doc, members.map(({ kind, id }) => ({ kind, id }))).clip).map((p) => p.x)
    if (xs.length) width = Math.max(...xs) - Math.min(...xs)
  }
  return Math.min(SPACING_MAX, Math.max(SPACING_DEFAULT_MIN, tidy(width)))
}

/** Makes the selection a repeat, count 3 along +x, and selects it: one commit "Repeat". False, with a toast, when it cannot. */
export function makeRepeat(): boolean {
  const house = useHouse.getState()
  const ui = useUI.getState()
  const problem = repeatProblem(house.doc, ui.selected)
  if (problem) {
    ui.toast(problem)
    return false
  }
  const members = membersOf(house.doc, ui.selected)
  if (members.length === 0) return false
  const id = crypto.randomUUID()
  const repeat: Repeat = { id, members, along: { x: defaultSpacing(house.doc, members), y: 0, z: 0 }, count: REPEAT_COUNT_DEFAULT }
  // A house near its cap of copies drawn one by one gets fewer.
  const { max, why } = countLimit({ ...house.doc, repeats: { ...house.doc.repeats, [id]: repeat } }, repeat, 'count')
  if (max < repeat.count) {
    repeat.count = max
    ui.toast(why)
  }
  house.commit('Repeat', (draft) => void (draft.repeats[id] = repeat))
  useUI.getState().setSelection({ kind: 'repeat', id })
  return true
}

/** A grid's second row count when the grid is switched on. */
export const ACROSS_COUNT_DEFAULT = 2

export type RepeatPatch = Partial<Pick<Repeat, 'along' | 'count' | 'across' | 'acrossCount'>>

/** What to change of a repeat; `across: null` switches the grid off, an `across` on a row switches it on. */
type Asked = Omit<RepeatPatch, 'across'> & { across?: Step3 | null }

/** The repeat as asked, whatever its caps say. */
function asAsked(current: Repeat, patch: Asked): Repeat {
  const next: Repeat = structuredClone(current)
  if (patch.along) next.along = patch.along
  if (patch.count !== undefined) next.count = Math.max(1, Math.round(patch.count))
  if (patch.across === null) {
    delete next.across
    delete next.acrossCount
  } else if (patch.across) {
    next.acrossCount ??= ACROSS_COUNT_DEFAULT
    next.across = patch.across
  }
  if (patch.acrossCount !== undefined && next.across) next.acrossCount = Math.max(1, Math.round(patch.acrossCount))
  return next
}

/** The repeat as asked, held to its caps, and which of them held it (SPEC v12 rules 2, 3). */
function edited(doc: HouseDoc, current: Repeat, patch: Asked): { next: Repeat; why?: string } {
  const next = asAsked(current, patch)
  let held: string | undefined
  // The count just changed gives way first; then the other, should the pair still be too many.
  const order: ('count' | 'acrossCount')[] = patch.count !== undefined ? ['count', 'acrossCount'] : ['acrossCount', 'count']
  for (const which of order) {
    if (which === 'acrossCount' && !next.across) continue
    const { max, why } = countLimit(doc, next, which)
    if (next[which]! > max) {
      next[which] = max
      held = why
    }
  }
  return { next, why: held }
}

/**
 * Each of several as asked, or why it stays as it was: the caps are the house's, so one that has no room until another has fewer is asked
 * again after that one (SPEC v57 rule 26). One that gets no more copies than it had is never refused.
 */
function editedEach(doc: HouseDoc, ids: readonly Id[], ask: (own: Repeat) => Asked): { repeats: HouseDoc['repeats']; refused: Map<Id, string> } {
  const refused = new Map<Id, string>()
  let repeats = doc.repeats
  let waiting = [...ids]
  for (let asked = Infinity; waiting.length < asked; ) {
    asked = waiting.length
    waiting = waiting.filter((id) => {
      const current = doc.repeats[id]
      const next = asAsked(current, ask(current))
      const { why } = edited({ ...doc, repeats }, current, ask(current))
      if (why && copyCells(next).length > copyCells(current).length) return refused.set(id, why)
      refused.delete(id)
      if (JSON.stringify(next) !== JSON.stringify(current)) repeats = { ...repeats, [id]: next }
      return false
    })
  }
  return { repeats, refused }
}

/**
 * The repeat's change as one commit; none when nothing changes. A count is held to its caps, with a toast saying which. v57 (SPEC v57
 * rules 25 and 26): of several each is changed by its own where `patch` asks, and what has no room for it stays as it was.
 */
export function editRepeat(ids: Ids, patch: Asked | ((own: Repeat) => Asked)): void {
  const { doc, commit } = useHouse.getState()
  const all = listOf(ids).filter((id) => Object.hasOwn(doc.repeats, id))
  if (all.length === 0) return
  const ask = typeof patch === 'function' ? patch : () => patch
  let { repeats } = doc
  if (all.length === 1) {
    const [id] = all
    const { next, why } = edited(doc, repeats[id], ask(repeats[id]))
    if (why) useUI.getState().toast(why)
    if (JSON.stringify(next) !== JSON.stringify(repeats[id])) repeats = { ...repeats, [id]: next }
  } else {
    const each = editedEach(doc, all, ask)
    repeats = each.repeats
    if (each.refused.size > 0) useUI.getState().toast(refusedText([...each.refused.values()], all.length, reasonOf(each.refused, all)))
  }
  const asked = ask(doc.repeats[all[0]])
  const label = Object.keys(asked).length === 1 && asked.count !== undefined ? 'Repeat count' : 'Edit repeat'
  if (repeats !== doc.repeats) commit(label, (draft) => void (draft.repeats = repeats))
}

/** "Edit original": selects the members, so they can be edited as usual (SPEC v12 rule 3). */
export function editOriginal(ids: Ids): void {
  const { doc } = useHouse.getState()
  const members = listOf(ids).flatMap((id) => (Object.hasOwn(doc.repeats, id) ? memberSelections(doc.repeats[id]) : []))
  if (members.length === 0) return
  // Set directly: the selection's lift would pick the repeat again for its members. A locked member is left out, as the
  // selection filter would leave it out (SPEC v14 rule 2, rule 4).
  const selected = members.filter((one) => {
    const thing = (recordsOf(doc, one.kind) as Record<Id, { id: Id }>)[one.id]
    return !thing || !isLocked(doc, one.kind as VisKind, thing)
  })
  useUI.setState({ selected, selection: selected.length === 1 ? selected[0] : null })
}

const moved = (p: { x: number; z: number }, s: Step3) => ({ x: Math.round((p.x + s.x) * 1e6) / 1e6 + 0, z: Math.round((p.z + s.z) * 1e6) / 1e6 + 0 })

/**
 * Break apart (SPEC v12 rule 3): every copy becomes a stored object with a new id (walls with their openings and
 * attached shapes), put in as a paste is, and the repeat goes. One commit "Break apart"; refused with a toast above
 * 2,000 objects or when the copies cannot stand where they are. v57 (SPEC v57 rule 26): of several, those that can.
 */
export function breakApart(ids: Ids): boolean {
  const house = useHouse.getState()
  const all = listOf(ids).filter((id) => Object.hasOwn(house.doc.repeats, id))
  const refused = new Map<Id, string>()
  const selected: Selection[] = []
  let doc = house.doc
  for (const id of all) {
    const broken = brokenApart(doc, doc.repeats[id])
    if (typeof broken === 'string') {
      refused.set(id, broken)
      selected.push({ kind: 'repeat', id })
    } else {
      doc = broken.doc
      selected.push(...broken.selected)
    }
  }
  if (refused.size > 0) useUI.getState().toast(refusedText([...refused.values()], all.length, reasonOf(refused, all)))
  if (doc === house.doc) return false
  house.commit('Break apart', (draft) => void Object.assign(draft, doc))
  useUI.getState().setSelected(selected)
  return true
}

/** The house with the repeat's copies as objects of their own, and all it was; or why they cannot be. */
function brokenApart(doc: HouseDoc, repeat: Repeat): { doc: HouseDoc; selected: Selection[] } | string {
  const { id } = repeat
  if (copyCells(repeat).length * objectsPerCell(doc, repeat) > BREAK_APART_MAX) {
    return `Break apart would make more than ${BREAK_APART_MAX.toLocaleString('en-GB')} objects`
  }
  const view = expandRepeats({ ...doc, repeats: { [id]: repeat } })
  const ours = (key: Id) => virtualOf(key)?.repeatId === id
  const ids = new Map<Id, Id>()
  const fresh = (key: Id) => {
    if (!ids.has(key)) ids.set(key, crypto.randomUUID())
    return ids.get(key)!
  }
  const take = <T extends { id: Id }>(record: Record<Id, T>): T[] =>
    Object.values(record).filter((one) => ours(one.id)).map((one) => ({ ...one, id: fresh(one.id) }))

  const walls = take(view.walls)
  const copiedWalls = new Set(Object.keys(view.walls).filter(ours))
  // A lone door or window's copies stand on a stored wall, which is not in the clip: they go in after it.
  const onStored: Opening[] = []
  const openings: Opening[] = []
  for (const o of Object.values(view.openings)) {
    if (!ours(o.id)) continue
    if (copiedWalls.has(o.wallId)) openings.push({ ...o, id: fresh(o.id), wallId: fresh(o.wallId) })
    else onStored.push({ ...o, id: fresh(o.id) })
  }
  const { steps, cells, columns, columnCopies, shapes } = instancedCopies(doc, repeat)
  const copiedColumns: Column[] = []
  const copiedShapes: FreeShape[] = []
  const attached: Attached[] = []
  steps.forEach((step, k) => {
    const [i, j] = cells[k]
    // v16 (rule 4): this copy's joins are its own; a shape whose partners are not all in the repeat loses its join.
    const joinOf = copiedJoins(shapes)
    for (const shape of shapes) {
      const copy: FreeShape = withJoin({ ...structuredClone(shape), id: crypto.randomUUID() }, joinOf(shape))
      if (isAttached(copy)) {
        // It goes with its wall's copy, where the wall has it.
        const wall = ids.get(virtualId(id, i, j, copy.attach.wallId))
        if (wall) attached.push({ ...copy, attach: { ...copy.attach, wallId: wall } })
        continue
      }
      // v50: on its floor's or roof's copy, when that is of the repeat; a member of its own, it lands on what is under it.
      const host = copy.host && ids.get(virtualId(id, i, j, copy.host.id))
      if (copy.host && host) copy.host = { ...copy.host, id: host }
      copiedShapes.push({ ...copy, at: moved(shape.at, step), lift: Math.round((shape.lift + step.y) * 1e6) / 1e6 })
    }
  })
  // v13: each column's own copies, an Up step writing its bottom (SPEC rule 14).
  columns.forEach((column, k) => {
    for (const step of columnCopies[k].steps) {
      const copy: Column = { ...structuredClone(column), id: crypto.randomUUID(), at: moved(column.at, step) }
      if (step.y !== 0) putBase(copy, raisedColumnBase(doc, column, step.y) ?? 0)
      copiedColumns.push(copy)
    }
  })
  const clip: Clip = {
    levels: doc.levels,
    walls,
    openings,
    ...(attached.length ? { attached } : {}),
    floors: take(view.floors),
    roofs: take(view.roofs),
    columns: copiedColumns,
    stairs: take(view.stairs),
    voids: take(view.voids),
    rooms: [],
    shapes: copiedShapes,
    // v18: furniture copies are in the view, as walls' and floors' are.
    furniture: take(view.furniture),
    wallTops: {},
    customColors: [],
  }
  const result = insertClip({ ...doc, repeats: Object.fromEntries(Object.entries(doc.repeats).filter(([key]) => key !== id)) }, clip, IDENTITY)
  if ('error' in result) {
    // A copy straight above its member lands on the member's wall line, which the wall tool calls "already here" (rule 20).
    return result.error === ALREADY && straightUp(repeat) ? STACKED_COPIES : result.error
  }
  for (const o of onStored) result.doc.openings[o.id] = o
  return { doc: result.doc, selected: [...memberSelections(repeat), ...result.selected, ...onStored.map((o): Selection => ({ kind: 'opening', id: o.id }))] }
}
