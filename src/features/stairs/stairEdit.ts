// The one-commit changes to stairs that a click or a card makes. Each is checked against the doc as it is now.
import { STAIR_GOING_MAX, STAIR_GOING_MIN, STAIR_GOING_STEP, STAIR_TREAD } from '../../core/constants'
import { bottomOf, stairClimb, stairRise } from '../../core/levels'
import { isBent, keepHead, stairDirection, stairKind, stairSplit, withBends } from '../../core/stairs'
import { useHouse } from '../../core/store'
import { styledStair } from '../../core/stairStyles'
import type { HouseDoc, Id, Side, Stair, StairBend, StairKind, StairStyle } from '../../core/types'
import { useUI } from '../../core/ui'
import { withStanding } from './landing'
import { STAIR_REFUSED, stairProblem } from './stairRules'

/**
 * False, and nothing happens, where a stair cannot stand: the red ghost already says so. v13: a foot on a platform
 * and a head on one set the stair's bottom and climb, in this same commit (SPEC v13 rules 10, 17).
 */
export function placeStair(choices: Omit<Stair, 'id'>): boolean {
  const { doc, commit } = useHouse.getState()
  const stair = withStanding(doc, { id: crypto.randomUUID(), ...choices })
  if (stairProblem(doc, stair)) return false
  commit('Place stair', (draft) => void (draft.stairs[stair.id] = stair))
  return true
}

/** The sides of a stair, as someone climbing it sees them. */
export type StairSide = 'right' | 'left'

const tidy = (metres: number) => Math.round(metres * 1e6) / 1e6

/**
 * The stair with one side pulled out (or in) until it is `width` wide (SPEC v7 Q2): the other side stays
 * where it is, so the foot's middle moves by half the change, toward the side that moved. Right is
 * (-along.z, along.x) for the climb direction, as in stairFootprint.
 */
export function widenSide(stair: Pick<Stair, 'at' | 'dir' | 'width'>, side: StairSide, width: number): Pick<Stair, 'at' | 'width'> {
  const along = stairDirection(stair.dir)
  const shift = ((side === 'right' ? 1 : -1) * (width - stair.width)) / 2
  return { width, at: { x: tidy(stair.at.x - along.z * shift), z: tidy(stair.at.z + along.x * shift) } }
}

/** Says why a stair was not changed. v55: one with `bends` can be refused for its own shape, so it is told which rule. */
const refuse = (stair: Stair, problem: string) => useUI.getState().toast(isBent(stair) ? problem : STAIR_REFUSED)

/** Commits a changed copy of a stair, or says why not. */
function change(label: string, id: Id, patch: (stair: Stair) => Partial<Stair>): void {
  const { doc, commit } = useHouse.getState()
  const current = doc.stairs[id]
  if (!current) return
  const next: Stair = { ...current, ...patch(current) }
  if (JSON.stringify(next) === JSON.stringify(current)) return
  const problem = stairProblem(doc, next)
  if (problem) {
    refuse(next, problem)
    return
  }
  commit(label, (draft) => void (draft.stairs[id] = next))
}

export const editStairWidth = (id: Id, width: number) => change('Edit stair', id, () => ({ width }))

/** v55: a stair whose foot, worked out from its head, never comes to rest: on the platform it misses, off the one it is on. */
export const STAIR_NO_FOOTING = 'Its first step would miss the platform it climbs from'

/**
 * v55 (SPEC v55 rule 9): the changed stair with its head where `before` has it, at the same height, and its foot on
 * whatever lies under it there. A platform makes the climb shorter, so the foot moves and is asked again. Null when that
 * never settles.
 */
function withHeadKept(doc: HouseDoc, before: Stair, after: Stair): Stair | null {
  const rise = stairRise(doc, before)
  const top = bottomOf(before) + rise
  let next = after
  for (let round = 0; round < 4; round++) {
    const climb = tidy(top - bottomOf(next))
    const placed = keepHead(before, next, rise, climb)
    // withStanding for the platform under the foot alone: the head has not moved, so nor has what it lands on.
    const { base } = withStanding(doc, placed)
    const { base: _, ...free } = placed
    void _
    const seated: Stair = { ...free, ...(base === undefined ? {} : { base }), ...(before.climb === undefined ? {} : { climb: tidy(top - (base ?? 0)) }) }
    if (bottomOf(seated) === bottomOf(next)) return seated
    next = seated
  }
  return null
}

/** Commits a stair of another shape with its head kept, or says why not. */
function reshape(id: Id, shape: (stair: Stair, height: number) => Stair): void {
  const { doc, commit } = useHouse.getState()
  const current = doc.stairs[id]
  if (!current) return
  const shaped = shape(current, stairRise(doc, current))
  if (JSON.stringify(shaped) === JSON.stringify(current)) return
  const next = withHeadKept(doc, current, shaped)
  const problem = next ? stairProblem(doc, next) : STAIR_NO_FOOTING
  if (!next || problem) {
    useUI.getState().toast(problem ?? STAIR_NO_FOOTING)
    return
  }
  commit('Edit stair', (draft) => void (draft.stairs[id] = next))
}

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
  else change('Edit stair', id, () => ({ kind }))
}
export function editStairTurn(id: Id, turn: Side): void {
  const stair = useHouse.getState().doc.stairs[id]
  if (!stair || !isBent(stair)) return change('Edit stair', id, () => ({ turn }))
  if (stair.bends.length === 0 || stair.bends[0].turn === turn) return
  editStairBends(id, stair.bends.map((bend) => ({ ...bend, turn: bend.turn === 'left' ? 'right' : 'left' })))
}
export function editStairSplit(id: Id, split: number): void {
  const stair = useHouse.getState().doc.stairs[id]
  if (!stair || !isBent(stair)) return change('Edit stair', id, () => ({ split }))
  editStairBends(id, stair.bends.map((bend, i) => (i === 0 ? { ...bend, steps: split } : bend)))
}

/** v55 (SPEC v55 rules 14 and 15): the stair's style, undefined for Plain; one commit, none when it has it already. */
export function setStairStyle(id: Id, style: StairStyle | undefined): void {
  const { doc, commit } = useHouse.getState()
  const current = doc.stairs[id]
  if (!current || current.style === style) return
  commit('Style', (draft) => void (draft.stairs[id] = styledStair(current, style)))
}

/**
 * v25: the card's Going (SPEC V23), kept in range on the 0.01 m steps; one commit, refused when the new outline cannot
 * stand. Back at STAIR_TREAD the field is left out again, as a stair saved before v25 has it.
 */
export function editStairGoing(id: Id, going: number): void {
  const { doc, commit } = useHouse.getState()
  const current = doc.stairs[id]
  if (!current) return
  const stepped = Math.round(going / STAIR_GOING_STEP) * STAIR_GOING_STEP
  const kept = Number(Math.min(STAIR_GOING_MAX, Math.max(STAIR_GOING_MIN, stepped)).toFixed(2))
  const next: Stair = { ...current }
  if (Math.abs(kept - STAIR_TREAD) < 1e-9) delete next.going
  else next.going = kept
  if (JSON.stringify(next) === JSON.stringify(current)) return
  const problem = stairProblem(doc, next)
  if (problem) {
    refuse(next, problem)
    return
  }
  commit('Edit stair', (draft) => void (draft.stairs[id] = next))
}

/** v12: the railing round the stair's hole, on or off. The outline does not change, so nothing can refuse it. */
export function setStairRailing(id: Id, railing: boolean): void {
  const { doc, commit } = useHouse.getState()
  const current = doc.stairs[id]
  if (!current || (current.railing ?? false) === railing) return
  commit('Edit stair', (draft) => void (draft.stairs[id].railing = railing))
}

/** v15: which flights carry a handrail, seen climbing; none is left out of the stair; v55: 'auto' for every open side. One commit, none when unchanged. */
export function setStairHandrail(id: Id, handrail: NonNullable<Stair['handrail']> | 'none'): void {
  const { doc, commit } = useHouse.getState()
  const current = doc.stairs[id]
  const next = handrail === 'none' ? undefined : handrail
  if (!current || current.handrail === next) return
  commit('Handrail', (draft) => {
    if (next === undefined) delete draft.stairs[id].handrail
    else draft.stairs[id].handrail = next
  })
}

/** The release of a side arrow: the stair wider or narrower on that side only. */
export const editStairSide = (id: Id, side: StairSide, width: number) =>
  change('Edit stair', id, (stair) => widenSide(stair, side, width))

/**
 * v13: the card's Climb, the metres the stair rises from its bottom (SPEC v13 rule 17). Back at the climb up to the
 * floor above, the field is left out again, as a stair saved before v13 has it.
 */
export function editStairClimb(id: Id, climb: number): void {
  const { doc, commit } = useHouse.getState()
  const current = doc.stairs[id]
  if (!current) return
  const natural = Math.round((stairClimb(doc, current.levelId) - bottomOf(current)) * 1e6) / 1e6
  const next: Stair = { ...current }
  if (Math.abs(climb - natural) < 1e-6) delete next.climb
  else next.climb = Math.round(climb * 1e6) / 1e6
  if (JSON.stringify(next) === JSON.stringify(current)) return
  // The rule that refuses it says why (a wall upstairs, no room), not only "cross a wall or leave the lot".
  const problem = stairProblem(doc, next)
  if (problem) {
    useUI.getState().toast(problem)
    return
  }
  commit('Edit stair', (draft) => void (draft.stairs[id] = next))
}
