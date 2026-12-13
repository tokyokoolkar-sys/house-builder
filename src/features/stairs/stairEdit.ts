// The one-commit changes to stairs that a click or a card makes. Each is checked against the doc as it is now.
import { STAIR_GOING_MAX, STAIR_GOING_MIN, STAIR_GOING_STEP, STAIR_TREAD } from '../../core/constants'
import { bottomOf, stairClimb } from '../../core/levels'
import { stairDirection } from '../../core/stairs'
import { useHouse } from '../../core/store'
import type { Id, Side, Stair, StairKind } from '../../core/types'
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

/** Commits a changed copy of a stair, or says why not. */
function change(label: string, id: Id, patch: (stair: Stair) => Partial<Stair>): void {
  const { doc, commit } = useHouse.getState()
  const current = doc.stairs[id]
  if (!current) return
  const next: Stair = { ...current, ...patch(current) }
  if (JSON.stringify(next) === JSON.stringify(current)) return
  if (stairProblem(doc, next)) {
    useUI.getState().toast(STAIR_REFUSED)
    return
  }
  commit(label, (draft) => void (draft.stairs[id] = next))
}

export const editStairWidth = (id: Id, width: number) => change('Edit stair', id, () => ({ width }))

/** v12: the card's Shape, Turn and "Landing after", one commit each; refused when the new outline cannot stand. */
export const editStairKind = (id: Id, kind: StairKind) => change('Edit stair', id, () => ({ kind }))
export const editStairTurn = (id: Id, turn: Side) => change('Edit stair', id, () => ({ turn }))
export const editStairSplit = (id: Id, split: number) => change('Edit stair', id, () => ({ split }))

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
  if (stairProblem(doc, next)) {
    useUI.getState().toast(STAIR_REFUSED)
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

/** v15: which flights carry a handrail, seen climbing; none is left out of the stair. One commit, none when unchanged. */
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
