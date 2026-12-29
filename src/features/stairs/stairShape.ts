// What a pull at a stair's arrow makes of it (SPEC v55 rules 26 to 30): from the stair as it was pressed, the arrow and how
// far it was pulled, the stair to show and, where it cannot go on, the sentence that says why. Pure, tested. Each arrow is a
// function that is made at the press and asked at every move; it answers from the pressed stair alone, so the way the
// pointer came does not matter, and it keeps what it has worked out.
import { STAIR_CLIMB_MIN, STAIR_WIDTH_MAX, STAIR_WIDTH_MIN } from '../../core/constants'
import { bottomOf, levelAbove, stairClimb, stairRise } from '../../core/levels'
import { keepHead, stairBends, stairDirection, stairKind, stairPlan, STAIR_SPLIT_MIN, withBends } from '../../core/stairs'
import type { HouseDoc, Side, Stair, StairBend, Vec2 } from '../../core/types'
import { flightWays } from './fit'
import { climbsUnderHead, withStanding } from './landing'
import { STAIR_TOO_FEW } from './stairFit'
import { stairProblem } from './stairRules'

/** The stair as a pull has it, and why it goes no further, or null when it went where it was pulled. */
export interface Shaped {
  stair: Stair
  stopped: string | null
}

/** The flight whose width an arrow pulls: the foot's or the head's. */
export type StairEnd = 'foot' | 'head'

/** a flight is bent from this far to the side on, and right round from here, metres */
export const BEND_QUARTER = 0.35
export const BEND_HALF = 1.3
/** a flight of this many steps can be bent: two on either side of the landing */
export const BEND_STEPS_MIN = 2 * STAIR_SPLIT_MIN
/** v14 rule 22: how high a stair on the top level may climb, where no floor stops it */
export const CLIMB_WITHOUT_LEVEL_ABOVE = 4
/** a stair's top catches a floor this many of the pull's steps away */
const CATCH_STEPS = 1.2
const EPSILON = 1e-9
/** a typed size is tried itself and none on the way to it: one step, longer than any */
export const AT_ONCE = 1000

/** v55: a stair whose foot, worked out from its head, never comes to rest: on the platform it misses, off the one it is on. */
export const STAIR_NO_FOOTING = 'Its first step would miss the platform it climbs from'

const tidy = (metres: number) => Math.round(metres * 1e6) / 1e6

/**
 * v55 (SPEC v55 rule 9): the changed stair with its head where `before` has it, at the same height, and its foot on
 * whatever lies under it there. A platform makes the climb shorter, so the foot moves and is asked again. Null when that
 * never settles.
 */
export function withHeadKept(doc: HouseDoc, before: Stair, after: Stair): Stair | null {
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

/** A stair, or why it cannot stand. */
type Tried = Stair | string

const tried = (doc: HouseDoc, stair: Stair | null): Tried => (stair ? (stairProblem(doc, stair) ?? stair) : STAIR_NO_FOOTING)

/** Works each key out once. */
function once<K, V>(work: (key: K) => V): (key: K) => V {
  const known = new Map<K, V>()
  return (key) => {
    if (!known.has(key)) known.set(key, work(key))
    return known.get(key)!
  }
}

/**
 * One value after another on the way to the one asked for: the pull stops at the last that fits. A stair that does not
 * fit as it stands (rule 34) is let through to the first place where it does, so that it can be pulled right.
 */
function goThrough(from: Stair, fits: boolean, values: readonly number[], at: (value: number) => Tried): Shaped {
  let shaped: Shaped = { stair: from, stopped: null }
  for (const value of values) {
    const next = at(value)
    if (typeof next !== 'string') shaped = { stair: next, stopped: null }
    else shaped = { ...shaped, stopped: next }
    if (shaped.stopped && fits) break
  }
  return shaped
}

/** The values from `from` (left out) to `to`, on the steps counted back from `to`. */
function stepsTo(from: number, to: number, step: number): number[] {
  const by = Math.sign(to - from) * step
  const count = Math.ceil(Math.abs(to - from) / step - 1e-6)
  return Array.from({ length: count }, (_, i) => tidy(to - by * (count - 1 - i)))
}

/**
 * Rule 26: a flight pulled to its right (metres, below 0 to its left) gets a quarter landing in its middle, further a
 * half one, and the stair's foot goes to the side pulled to. Where a half one does not fit the quarter one stays.
 */
export function bending(doc: HouseDoc, stair: Stair, flight: number): (pull: number) => Shaped {
  const rise = stairRise(doc, stair)
  const plan = stairPlan(stair, rise)
  const bends = stairBends(stair, rise)
  const { right } = flightWays(stair, plan.flights[flight])
  const { risers } = plan.flights[flight]
  const bent = (steps: number, turn: Side, half: boolean): Stair => {
    const landing: StairBend = { steps, turn, ...(half ? { half: true as const } : {}) }
    const above = bends.slice(flight).map((bend, i) => (i === 0 ? { ...bend, steps: risers - steps } : bend))
    return withBends(stair, [...bends.slice(0, flight), landing, ...above])
  }
  // The middle first, then the steps nearest to it, the lower one first.
  const places = Array.from({ length: Math.max(0, risers - BEND_STEPS_MIN + 1) }, (_, i) => i + STAIR_SPLIT_MIN).sort(
    (p, q) => Math.abs(p - risers / 2) - Math.abs(q - risers / 2) || p - q,
  )
  // Which way the landing turns for the foot to go to one side: the shape alone says it, whatever lies under the foot there.
  const turnTo = (side: Side, steps: number, half: boolean): Side => {
    const [r, l] = (['right', 'left'] as const).map((turn) => keepHead(stair, bent(steps, turn, half), rise).at)
    const further = (r.x - l.x) * right.x + (r.z - l.z) * right.z
    // Level with each other, as far as a stored foot tells: the turn that brings the flight below in from that side.
    if (Math.abs(further) < 1e-5) return side
    return further > 0 === (side === 'right') ? 'right' : 'left'
  }
  const landingTo = once((key: 'left' | 'right' | 'half left' | 'half right'): Tried => {
    const half = key.startsWith('half')
    const side = key.endsWith('right') ? 'right' : 'left'
    if (places.length === 0) return STAIR_TOO_FEW
    let why: string | null = null
    for (const steps of places) {
      const next = tried(doc, withHeadKept(doc, stair, bent(steps, turnTo(side, steps, half), half)))
      if (typeof next !== 'string') return next
      why ??= next
    }
    return why!
  })
  return (pull) => {
    const far = Math.abs(pull) + EPSILON
    if (far < BEND_QUARTER) return { stair, stopped: null }
    const side = pull > 0 ? 'right' : 'left'
    const next = landingTo(far < BEND_HALF ? side : `half ${side}`)
    if (typeof next !== 'string') return { stair: next, stopped: null }
    const quarter = landingTo(side)
    return { stair: typeof quarter === 'string' ? stair : quarter, stopped: next }
  }
}

/** Rule 27: a landing so many steps up (below 0 down): the flight under it gets them from the one over it, or gives them. */
export function sliding(doc: HouseDoc, stair: Stair, landing: number): (steps: number) => Shaped {
  const rise = stairRise(doc, stair)
  const plan = stairPlan(stair, rise)
  const bends = stairBends(stair, rise)
  const [under, over] = [plan.flights[landing].risers, plan.flights[landing + 1].risers]
  const fits = stairProblem(doc, stair) === null
  const moved = once((steps: number): Tried => {
    if (under + steps < STAIR_SPLIT_MIN || over - steps < STAIR_SPLIT_MIN) return STAIR_TOO_FEW
    const next = bends.map((bend, i) => (i === landing ? { ...bend, steps: under + steps } : i === landing + 1 ? { ...bend, steps: over - steps } : bend))
    return tried(doc, withHeadKept(doc, stair, withBends(stair, next)))
  })
  return (steps) => goThrough(stair, fits, stepsTo(0, Math.round(steps), 1), moved)
}

/**
 * Rule 28: the first flight goes where its foot is nearest to the point, among the places that fit: a quarter turn or
 * right round, to either side, or straight on, which joins it to the second. Where a nearer place does not fit the
 * sentence says why.
 */
export function swinging(doc: HouseDoc, stair: Stair): (foot: Vec2) => Shaped {
  const rise = stairRise(doc, stair)
  const [first, ...rest] = stairBends(stair, rise)
  if (!first) return () => ({ stair, stopped: null })
  const turned = (turn: Side, half: boolean): StairBend[] => {
    // A U from before v55 keeps its flights side by side on either side.
    const close = half && first.half && first.close
    return [{ steps: first.steps, turn, ...(half ? { half: true as const } : {}), ...(close ? { close } : {}) }, ...rest]
  }
  const now = (bend: StairBend) => bend.turn === first.turn && !bend.half === !first.half
  const straightOn = rest.length > 0 ? [{ ...rest[0], steps: rest[0].steps + first.steps }, ...rest.slice(1)] : []
  const places = [turned('left', false), turned('right', false), turned('left', true), turned('right', true), straightOn].map((bends, i) => {
    if (i < 4 && now(bends[0])) return { at: stair.at, stair, problem: stairProblem(doc, stair) }
    const shaped = withBends(stair, bends)
    const next = withHeadKept(doc, stair, shaped)
    // One that finds no footing is where its foot would be, to say so when the pointer is nearest to that.
    return next ? { at: next.at, stair: next, problem: stairProblem(doc, next) } : { at: keepHead(stair, shaped, rise).at, stair, problem: STAIR_NO_FOOTING }
  })
  return (foot) => {
    const off = ({ at }: { at: Vec2 }) => Math.hypot(at.x - foot.x, at.z - foot.z)
    const near = [...places].sort((p, q) => off(p) - off(q))
    const fitting = near.find(({ problem }) => problem === null)
    return { stair: fitting?.stair ?? stair, stopped: near[0].problem }
  }
}

/**
 * Rule 29: the stair `width` wide, step by step from what it is. At the foot's flight the other side stays where it is
 * (as before v55); at the head's the middle of the head does (rule 9), so both its sides move.
 */
export function widening(doc: HouseDoc, stair: Stair, end: StairEnd, side: Side): (width: number, step: number) => Shaped {
  const fits = stairProblem(doc, stair) === null
  // The middle of the foot moves with the side: on a platform it may not come off it. One that stands on none is not asked.
  const footed = (next: Stair) => withStanding(doc, next).base === stair.base
  const seated = stair.base !== undefined && footed(stair)
  const wide = once((width: number): Tried => {
    if (end === 'head') return tried(doc, withHeadKept(doc, stair, { ...stair, width }))
    const next = { ...stair, ...widenSide(stair, side, width) }
    return seated && !footed(next) ? STAIR_NO_FOOTING : tried(doc, next)
  })
  return (width, step) => goThrough(stair, fits, stepsTo(stair.width, Math.min(STAIR_WIDTH_MAX, Math.max(STAIR_WIDTH_MIN, width)), step), wide)
}

/**
 * The stair with one side pulled out (or in) until it is `width` wide (SPEC v7 Q2): the other side stays
 * where it is, so the foot's middle moves by half the change, toward the side that moved. Right is
 * (-along.z, along.x) for the climb direction, as in stairFootprint. v55: a spiral grows round its post, which stays.
 */
export function widenSide(stair: Pick<Stair, 'at' | 'dir' | 'width' | 'kind'>, side: Side, width: number): Pick<Stair, 'at' | 'width'> {
  if (stair.kind === 'spiral') return { width, at: stair.at }
  const along = stairDirection(stair.dir)
  const shift = ((side === 'right' ? 1 : -1) * (width - stair.width)) / 2
  return { width, at: { x: tidy(stair.at.x - along.z * shift), z: tidy(stair.at.z + along.x * shift) } }
}

/** The metres a stair climbs up to the floor above, or up to the next level's when there will be one. */
const fullClimb = (doc: HouseDoc, stair: Stair): number => tidy(stairClimb(doc, stair.levelId) - bottomOf(stair))

/** The highest this stair may climb: to the floor above; with none, 4 m, but never less than it does now (SPEC v14 rule 22). */
export const highestClimb = (doc: HouseDoc, stair: Stair): number =>
  levelAbove(doc, stair.levelId) ? fullClimb(doc, stair) : Math.max(CLIMB_WITHOUT_LEVEL_ABOVE, stairRise(doc, stair))

/** The stair climbing so high, its foot where it is; up to the floor above the field is left out, as a stair saved before v13 has it. */
export function withClimb(doc: HouseDoc, stair: Stair, climb: number): Stair {
  const next: Stair = { ...stair, climb: tidy(climb) }
  if (Math.abs(climb - fullClimb(doc, stair)) < 1e-6) delete next.climb
  return next
}

/** Rule 30: the stair climbing `climb` metres, step by step from what it does now; it catches the floor above and a platform under its head. */
export function climbing(doc: HouseDoc, stair: Stair): (climb: number, step: number) => Shaped {
  const fits = stairProblem(doc, stair) === null
  const now = stairRise(doc, stair)
  const max = highestClimb(doc, stair)
  const floors = [...climbsUnderHead(doc, stair), ...(levelAbove(doc, stair.levelId) ? [max] : [])]
  const high = once((climb: number): Tried => tried(doc, withClimb(doc, stair, climb)))
  return (climb, step) => {
    const asked = Math.min(max, Math.max(STAIR_CLIMB_MIN, climb))
    const caught = floors.filter((floor) => Math.abs(floor - asked) <= step * CATCH_STEPS).sort((p, q) => Math.abs(p - asked) - Math.abs(q - asked))[0]
    return goThrough(stair, fits, stepsTo(now, caught ?? asked, step), high)
  }
}

/** v57 (SPEC v57 rule 26): a stair that climbs along with the one that is held: so high and no other height, whatever floor is near. */
export function climbed(doc: HouseDoc, stair: Stair, climb: number): Shaped {
  const next = tried(doc, withClimb(doc, stair, climb))
  return typeof next === 'string' ? { stair, stopped: next } : { stair: next, stopped: null }
}

/** v57: why these stairs, each of which fits by itself, cannot all be as they are pulled at once; null when they can. */
export function clashOf(doc: HouseDoc, stairs: readonly Stair[]): string | null {
  const house = { ...doc, stairs: { ...doc.stairs, ...Object.fromEntries(stairs.map((stair) => [stair.id, stair])) } }
  for (const stair of stairs) {
    const problem = stairProblem(house, stair)
    // One that stood in the way of something before the pull goes on doing so, as it does by itself.
    if (problem && stairProblem(doc, doc.stairs[stair.id]) === null) return problem
  }
  return null
}

/** What a stair's shape is called: "Straight", "Quarter turn", "Half turn", "3 landings", "Spiral". */
export function shapeName(stair: Stair, rise: number): string {
  if (stairKind(stair) === 'spiral') return 'Spiral'
  const bends = stairBends(stair, rise)
  if (bends.length > 1) return `${bends.length} landings`
  return bends.length === 0 ? 'Straight' : bends[0].half ? 'Half turn' : 'Quarter turn'
}

/** The same with its steps, flight by flight: "Quarter turn · 9 + 9 steps" (rule 31). */
export function shapeWords(stair: Stair, rise: number): string {
  const { flights } = stairPlan(stair, rise)
  return `${shapeName(stair, rise)} · ${flights.map((flight) => flight.risers).join(' + ')} steps`
}
