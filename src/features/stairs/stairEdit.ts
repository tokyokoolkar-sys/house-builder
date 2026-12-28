// The one-commit changes to stairs that a click or a card makes. Each is checked against the doc as it is now.
import { STAIR_GOING_MAX, STAIR_GOING_MIN, STAIR_GOING_STEP, STAIR_TREAD } from '../../core/constants'
import { stairRise } from '../../core/levels'
import { isBent, stairBends, stairKind, stairSplit, withBends } from '../../core/stairs'
import { useHouse } from '../../core/store'
import { styledStair } from '../../core/stairStyles'
import type { HouseDoc, Id, Side, Stair, StairBend, StairKind, StairStyle } from '../../core/types'
import { useUI } from '../../core/ui'
import { stairLookOf, type StairLook } from '../bar/pictures'
import { withStanding } from './landing'
import { STAIR_REFUSED, stairProblem } from './stairRules'
import { rememberStair } from './stairSettings'
import { STAIR_NO_FOOTING, withClimb, withHeadKept } from './stairShape'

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

/** v55: the release of a stair's arrow: the stair as it was shown, which fits (stairShape). */
export function saveShaped(stair: Stair): void {
  if (JSON.stringify(stair) !== JSON.stringify(useHouse.getState().doc.stairs[stair.id])) save('Edit stair', stair)
}

/** Says why a stair was not changed. v55: one with `bends` can be refused for its own shape, so it is told which rule. */
const refuse = (stair: Stair, problem: string) => useUI.getState().toast(isBent(stair) ? problem : STAIR_REFUSED)

/** Commits a changed copy of a stair, or says why not. */
function change(id: Id, patch: (stair: Stair) => Partial<Stair>): void {
  const { doc } = useHouse.getState()
  const current = doc.stairs[id]
  if (!current) return
  const next: Stair = { ...current, ...patch(current) }
  if (JSON.stringify(next) === JSON.stringify(current)) return
  const problem = stairProblem(doc, next)
  if (problem) {
    refuse(next, problem)
    return
  }
  save('Edit stair', next)
}

export const editStairWidth = (id: Id, width: number) => change(id, () => ({ width }))

/** Commits a stair of another shape with its head kept, or says why not. */
function reshape(id: Id, shape: (stair: Stair, height: number) => Stair): void {
  const { doc } = useHouse.getState()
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
  save('Edit stair', next)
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
  else change(id, () => ({ kind }))
}
export function editStairTurn(id: Id, turn: Side): void {
  const stair = useHouse.getState().doc.stairs[id]
  if (!stair || !isBent(stair)) return change(id, () => ({ turn }))
  if (stair.bends.length === 0 || stair.bends[0].turn === turn) return
  editStairBends(id, stair.bends.map((bend) => ({ ...bend, turn: bend.turn === 'left' ? 'right' : 'left' })))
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
export function setStairLook(id: Id, look: StairLook): void {
  const { doc } = useHouse.getState()
  const current = doc.stairs[id]
  if (!current || stairLookOf(current) === look) return
  const next = asLook(doc, current, look)
  if (typeof next === 'string') useUI.getState().toast(next)
  else save('Style', next)
}

/**
 * v25: the card's Going (SPEC V23), kept in range on the 0.01 m steps; one commit, refused when the new outline cannot
 * stand. Back at STAIR_TREAD the field is left out again, as a stair saved before v25 has it.
 */
export function editStairGoing(id: Id, going: number): void {
  const { doc } = useHouse.getState()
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
  save('Edit stair', next)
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

/**
 * v13: the card's Climb, the metres the stair rises from its bottom (SPEC v13 rule 17). Back at the climb up to the
 * floor above, the field is left out again, as a stair saved before v13 has it.
 */
export function editStairClimb(id: Id, climb: number): void {
  const { doc } = useHouse.getState()
  const current = doc.stairs[id]
  if (!current) return
  const next = withClimb(doc, current, climb)
  if (JSON.stringify(next) === JSON.stringify(current)) return
  // The rule that refuses it says why (a wall upstairs, no room), not only "cross a wall or leave the lot".
  const problem = stairProblem(doc, next)
  if (problem) {
    useUI.getState().toast(problem)
    return
  }
  save('Edit stair', next)
}
