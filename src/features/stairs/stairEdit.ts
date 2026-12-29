// The one-commit changes to stairs that a click or a card makes. Each is checked against the doc as it is now.
import { STAIR_GOING_MAX, STAIR_GOING_MIN, STAIR_GOING_STEP, STAIR_TREAD } from '../../core/constants'
import { editEach, given, type Given, type Ids } from '../../core/editEach'
import { stairRise } from '../../core/levels'
import { isBent, stairBends, stairKind, stairSplit, withBends } from '../../core/stairs'
import { useHouse } from '../../core/store'
import { styledStair } from '../../core/stairStyles'
import type { HouseDoc, Id, Side, Stair, StairBend, StairKind, StairStyle } from '../../core/types'
import { stairLookOf, type StairLook } from '../bar/pictures'
import { withStanding } from './landing'
import { STAIR_REFUSED, stairProblem } from './stairRules'
import { rememberStair } from './stairSettings'
import { AT_ONCE, highestClimb, STAIR_NO_FOOTING, withClimb, withHeadKept, widening, type StairEnd } from './stairShape'

/** Commits a stair as it now is. v55 (SPEC v55 rule 35): the tool's next stair takes after it. */
function save(label: string, stair: Stair): void {
  useHouse.getState().commit(label, (draft) => void (draft.stairs[stair.id] = stair))
  rememberStair(stair)
}

/**
 * The new stair's id; null, and nothing happens, where a stair cannot stand: the red ghost already says so. v13: a foot on
 * a platform and a head on one set the stair's bottom and climb, in this same commit (SPEC v13 rules 10, 17).
 */
export function placeStair(choices: Omit<Stair, 'id'>): Id | null {
  const { doc } = useHouse.getState()
  const stair = withStanding(doc, { ...choices, id: crypto.randomUUID() })
  if (stairProblem(doc, stair)) return null
  save('Place stair', stair)
  return stair.id
}

const same = (a: Stair, b: Stair) => JSON.stringify(a) === JSON.stringify(b)

/** v57: one commit that changes each of these stairs, or says why not; the tool's next stair takes after the last of them. */
function edit(label: string, ids: Ids, to: (stair: Stair, doc: HouseDoc) => Stair | string): void {
  const last = editEach(label, 'stair', ids, to).at(-1)
  if (last) rememberStair(last)
}

/** v55: the release of a stair's arrow: the stair as it was shown, which fits (stairShape); v57: and those selected with it, the held one last. */
export function saveShaped(...shown: readonly Stair[]): void {
  const now = new Map(shown.map((stair) => [stair.id, stair]))
  edit('Edit stair', [...now.keys()], ({ id }) => now.get(id)!)
}

/** v57 (SPEC v57 rule 26): a width typed for several: each has it where a pull at that side would, or stays as it was. */
export const editStairSide = (ids: Ids, end: StairEnd, side: Side, width: number): void =>
  edit('Edit stair', ids, (stair, doc) => {
    const { stair: next, stopped } = widening(doc, stair, end, side)(width, AT_ONCE)
    return stopped ?? next
  })

/** The stair as it would be, or why it was not changed. v55: one with `bends` can be refused for its own shape, so it is told which rule. */
function allowed(doc: HouseDoc, current: Stair, next: Stair): Stair | string {
  if (same(next, current)) return current
  const problem = stairProblem(doc, next)
  return problem ? (isBent(next) ? problem : STAIR_REFUSED) : next
}

/** Commits a changed copy of each stair, or says why not. */
const change = (ids: Ids, patch: (stair: Stair) => Partial<Stair>): void => edit('Edit stair', ids, (stair, doc) => allowed(doc, stair, { ...stair, ...patch(stair) }))

export const editStairWidth = (ids: Ids, width: Given<number>) => change(ids, (stair) => ({ width: given(width, stair.width) }))

/** A stair of another shape with its head kept, or why it cannot be. */
function reshaped(doc: HouseDoc, current: Stair, shaped: Stair): Stair | string {
  if (same(shaped, current)) return current
  const next = withHeadKept(doc, current, shaped)
  return next ? (stairProblem(doc, next) ?? next) : STAIR_NO_FOOTING
}

/** Commits a stair of another shape with its head kept, or says why not. */
const reshape = (ids: Ids, shape: (stair: Stair, height: number) => Stair): void => edit('Edit stair', ids, (stair, doc) => reshaped(doc, stair, shape(stair, stairRise(doc, stair))))

/** v55 (SPEC v55 rules 1, 2, 9): the stair shaped by these landings, its head where it was; one commit, or the reason it cannot. */
export const editStairBends = (id: Id, bends: StairBend[]) => reshape(id, (stair) => withBends(stair, bends))

/**
 * v55 (SPEC v55 rule 2): what the card's Shape makes of a stair that has `bends`: they are written anew, with the steps and
 * the turn of its first landing; a spiral turned back to the shape its kept ones have takes them up again.
 */
function ofKind(stair: Stair & { bends: StairBend[] }, kind: StairKind, height: number): Stair {
  const [first] = stair.bends
  if (kind === 'spiral') return { ...stair, kind, ...(first ? { turn: first.turn } : {}) }
  const { kind: was, ...flights } = stair
  if (stairKind(flights) === kind) return was === 'spiral' ? withBends(flights, stair.bends) : stair
  if (kind === 'straight') return withBends(flights, [])
  const bend: StairBend = { steps: first?.steps ?? stairSplit({ going: stair.going }, height), turn: first?.turn ?? stair.turn ?? 'left' }
  return withBends(flights, [kind === 'u' ? { ...bend, half: true } : bend])
}

/**
 * v12: the card's Shape, Turn and "Landing after", one commit each; refused when the new outline cannot stand. v55: on a
 * stair with `bends` they change those: Turn mirrors them all, so the first turns as chosen, and "Landing after" is the first's.
 */
export function editStairKind(id: Id, kind: StairKind): void {
  const bends = useHouse.getState().doc.stairs[id]?.bends
  if (bends) reshape(id, (stair, height) => ofKind({ ...stair, bends }, kind, height))
  else change(id, () => ({ kind }))
}
export function editStairTurn(ids: Ids, turn: Side): void {
  edit('Edit stair', ids, (stair, doc) => {
    if (!isBent(stair)) return allowed(doc, stair, { ...stair, turn })
    if (stair.bends.length === 0 || stair.bends[0].turn === turn) return stair
    return reshaped(doc, stair, withBends(stair, stair.bends.map((bend) => ({ ...bend, turn: bend.turn === 'left' ? 'right' : 'left' }))))
  })
}
export function editStairSplit(id: Id, split: number): void {
  const stair = useHouse.getState().doc.stairs[id]
  if (!stair || !isBent(stair)) return change(id, () => ({ split }))
  editStairBends(id, stair.bends.map((bend, i) => (i === 0 ? { ...bend, steps: split } : bend)))
}

/** v55 (SPEC v55 rules 14 and 15): the stair's style, undefined for Plain; one commit, none when it has it already. */
export function setStairStyle(id: Id, style: StairStyle | undefined): void {
  const current = useHouse.getState().doc.stairs[id]
  if (!current || current.style === style) return
  save('Style', styledStair(current, style))
}

/**
 * v55 (SPEC v55 rule 41): the shape a picture stands for: the spiral, or on a spiral the flights and landings it had, which it
 * keeps for that as they were put, also those the storey is too low for now; the same back where it has that shape. `height` is
 * what it climbs, for a stair from before v55 with an L or a U.
 */
export function shapedFor<T extends Pick<Stair, 'width' | 'kind' | 'turn' | 'split' | 'bends' | 'going'>>(stair: T, look: StairLook, height: number): T {
  if ((stair.kind === 'spiral') === (look === 'spiral')) return stair
  const next = { ...stair }
  delete next.split
  if (look === 'spiral') {
    const bends = stair.bends ?? stairBends({ ...stair, going: stair.going }, height)
    return { ...next, kind: 'spiral', ...(bends.length > 0 ? { bends, turn: bends[0].turn } : {}) }
  }
  delete next.kind
  delete next.turn
  return next
}

const styleOf = (look: StairLook): StairStyle | undefined => (look === 'plain' || look === 'spiral' ? undefined : look)

/** The stair as this picture would have it, its head where it was, or, as a spiral has none to go by, its foot where either is one; or why it cannot stand so. A change of style alone asks nothing. */
function asLook(doc: HouseDoc, current: Stair, look: StairLook): Stair | string {
  const styled = styledStair(current, styleOf(look))
  const shaped = shapedFor(styled, look, stairRise(doc, current))
  if (shaped === styled) return styled
  const next = withHeadKept(doc, current, shaped)
  return next ? (stairProblem(doc, next) ?? next) : STAIR_NO_FOOTING
}

/** v55 (SPEC v55 rule 41): why the stair cannot take the other shape, the spiral or its flights; null when it can. */
export function otherShapeProblem(doc: HouseDoc, stair: Stair): string | null {
  const other = asLook(doc, stair, stair.kind === 'spiral' ? 'plain' : 'spiral')
  return typeof other === 'string' ? other : null
}

/** v55 (SPEC v55 rules 39 and 41): another picture picked for a stair: its style and its shape in one commit, or the reason it cannot. */
export const setStairLook = (ids: Ids, look: StairLook): void => edit('Style', ids, (stair, doc) => (stairLookOf(stair) === look ? stair : asLook(doc, stair, look)))

/**
 * v25: the card's Going (SPEC V23), kept in range on the 0.01 m steps; one commit, refused when the new outline cannot
 * stand. Back at STAIR_TREAD the field is left out again, as a stair saved before v25 has it.
 */
export function editStairGoing(ids: Ids, going: Given<number>): void {
  edit('Edit stair', ids, (stair, doc) => {
    const stepped = Math.round(given(going, stair.going ?? STAIR_TREAD) / STAIR_GOING_STEP) * STAIR_GOING_STEP
    const kept = Number(Math.min(STAIR_GOING_MAX, Math.max(STAIR_GOING_MIN, stepped)).toFixed(2))
    const next: Stair = { ...stair }
    if (Math.abs(kept - STAIR_TREAD) < 1e-9) delete next.going
    else next.going = kept
    return allowed(doc, stair, next)
  })
}

/** v12: the railing round the stair's hole, on or off. The outline does not change, so nothing can refuse it. */
export function setStairRailing(ids: Ids, railing: boolean): void {
  editEach('Edit stair', 'stair', ids, (stair) => ((stair.railing ?? false) === railing ? stair : { ...stair, railing }))
}

/** v15: which flights carry a handrail, seen climbing; none is left out of the stair; v55: 'auto' for every open side. One commit, none when unchanged. */
export function setStairHandrail(ids: Ids, handrail: NonNullable<Stair['handrail']> | 'none'): void {
  editEach('Handrail', 'stair', ids, (stair) => {
    const next = { ...stair }
    if (handrail === 'none') delete next.handrail
    else next.handrail = handrail
    return next
  })
}

/**
 * v13: the card's Climb, the metres the stair rises from its bottom (SPEC v13 rule 17). Back at the climb up to the
 * floor above, the field is left out again, as a stair saved before v13 has it.
 */
export function editStairClimb(ids: Ids, climb: Given<number>): void {
  edit('Edit stair', ids, (stair, doc) => {
    const own = stairRise(doc, stair)
    // A step more of several ends where each one's own climb does; a height typed for all is refused by those it is too high for.
    const next = withClimb(doc, stair, typeof climb === 'number' ? climb : Math.min(climb(own), Math.max(own, highestClimb(doc, stair))))
    // The rule that refuses it says why (a wall upstairs, no room), not only "cross a wall or leave the lot".
    return same(next, stair) ? stair : (stairProblem(doc, next) ?? next)
  })
}
