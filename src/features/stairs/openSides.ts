// v55 (SPEC v55 rule 11): which sides of a stair are open, for a handrail that puts itself on: every step's side and every
// outer edge of a landing with no wall beside it. Pure, tested. Drawing and Walk both read it, over the house as shown.
import { bottomOf, levelAbove, levelBase, levelTop, stairRise, wallsOnLevel, wallTop } from '../../core/levels'
import { stairPlan, type StairLocal } from '../../core/stairs'
import type { HouseDoc, Stair } from '../../core/types'
import { clipToRect } from '../furniture/clashes'
import { landingPath, type OpenSides, type Stretch } from './handrails'
import { flightTreads } from './stairGeometry'
import { bodyInFrame } from './stairRules'

/** a wall this near a side closes it, where it rises this far over the step */
const NEAR = 0.15
const OVER = 0.9
/** with no more than this left open a side is closed; and no more than this of a wall along the side's line is its end, not a wall alongside */
const SHORT = 0.3
/** a wall may reach this far into the stair and still only touch it (stairRules TOUCH_SLACK) */
const TOUCH = 0.01
const EPSILON = 1e-6

/** A wall's body in the stair's frame, and the heights it stands between, metres from the stair's bottom. */
interface Standing {
  quads: ReturnType<typeof bodyInFrame>
  bottom: number
  top: number
}

function wallsRound(doc: HouseDoc, stair: Stair): Standing[] {
  const base = levelBase(doc, stair.levelId) + bottomOf(stair)
  // A wall up to the ceiling closes the last steps too, though it rises less over them: past it lies the floor above.
  const ceiling = levelAbove(doc, stair.levelId) ? levelTop(doc, stair.levelId) : Infinity
  return wallsOnLevel(doc, stair.levelId).map((wall) => {
    const foot = levelBase(doc, wall.levelId)
    const top = foot + wallTop(doc, wall)
    return { quads: bodyInFrame(wall, stair), bottom: foot + bottomOf(wall) - base, top: top >= ceiling - EPSILON ? Infinity : top - base }
  })
}

/** The stretches in order, those that meet made one. */
function merged(stretches: Stretch[]): Stretch[] {
  const out: Stretch[] = []
  for (const [from, to] of stretches.sort((p, q) => p[0] - q[0])) {
    const last = out.at(-1)
    if (last && from <= last[1] + 1e-3) last[1] = Math.max(last[1], to)
    else out.push([from, to])
  }
  return out
}

/**
 * The parts of a side a → b that walls close, for a step at `height`. The side runs along f or s, and the stair lies on its
 * other side from `out`. A wall is measured along the side's whole line, past both ends: beside one step it is still a wall.
 */
function closedAlong(walls: readonly Standing[], a: StairLocal, b: StairLocal, out: StairLocal): (height: number) => Stretch[] {
  const length = Math.hypot(b.f - a.f, b.s - a.s)
  const way = { f: (b.f - a.f) / length, s: (b.s - a.s) / length }
  const corners = [a, b].flatMap((p) => [-TOUCH, NEAR + EPSILON].map((d) => ({ f: p.f + out.f * d, s: p.s + out.s * d })))
  const [fs, ss] = [corners.map((p) => p.f), corners.map((p) => p.s)]
  const line = out.f ? { x0: Math.min(...fs), x1: Math.max(...fs), z0: -Infinity, z1: Infinity } : { x0: -Infinity, x1: Infinity, z0: Math.min(...ss), z1: Math.max(...ss) }
  const beside = walls.flatMap(({ quads, bottom, top }) =>
    quads.flatMap((quad) => {
      const along = clipToRect(quad, line).map((p) => (p.x - a.f) * way.f + (p.z - a.s) * way.s)
      return along.length < 3 ? [] : [{ from: Math.min(...along), to: Math.max(...along), bottom, top }]
    }),
  )
  return (height) => {
    const closing = beside.filter(({ bottom, top }) => bottom <= height + EPSILON && top >= height + OVER - EPSILON)
    return merged(closing.map(({ from, to }): Stretch => [from, to]))
      .filter(([from, to]) => to - from > SHORT + EPSILON && to > 0 && from < length)
      .map(([from, to]) => [Math.max(0, from), Math.min(length, to)])
  }
}

/** None when a wall leaves hardly any of it open: a side is closed then. One with no wall is open however short: a flight of 2 steps. */
function enough(open: Stretch[], length: number): Stretch[] {
  const left = open.reduce((sum, [from, to]) => sum + to - from, 0)
  return left > SHORT + EPSILON || left >= length - EPSILON ? open : []
}

/** What is left of a side this long once the closed parts are out. */
function between(closed: readonly Stretch[], length: number): Stretch[] {
  const open: Stretch[] = []
  let done = 0
  for (const [from, to] of [...closed, [length, length]]) {
    // A crack between two walls holds no handrail.
    if (from - done > TOUCH) open.push([done, from])
    done = Math.max(done, to)
  }
  return open
}

/** The open parts of every flight's sides and every landing's outer edges; none for a spiral, whose handrail is its outer one. */
export function openSides(doc: HouseDoc, stair: Stair): OpenSides {
  const plan = stairPlan(stair, stairRise(doc, stair))
  const walls = wallsRound(doc, stair)
  const half = plan.width / 2
  const flights = plan.flights.map((flight) => {
    const treads = flightTreads(flight)
    const { at, along, going } = flight
    const side = (sign: 1 | -1): Stretch[] => {
      if (treads.length === 0) return []
      const out = { f: -along.s * sign, s: along.f * sign }
      const point = (d: number) => ({ f: at.f + along.f * d + out.f * half, s: at.s + along.s * d + out.s * half })
      const closed = closedAlong(walls, point(0), point(treads.length * going), out)
      // By whole steps, each closed when its middle is.
      const open = treads.filter(({ from, to, top }) => !closed(top).some(([s, t]) => s <= (from + to) / 2 && (from + to) / 2 <= t))
      return enough(merged(open.map(({ from, to }): Stretch => [from, to])), treads.length * going)
    }
    return { left: side(-1), right: side(1) }
  })
  const landings = plan.landings.map(({ from, to, top }, i) => {
    const path = landingPath(plan, i, 0)
    const middle = { f: (from.f + to.f) / 2, s: (from.s + to.s) / 2 }
    return path.slice(1).map((b, k) => {
      const a = path[k]
      const length = Math.hypot(b.f - a.f, b.s - a.s)
      // Square to the edge, away from the landing's middle.
      const out = a.f === b.f ? { f: Math.sign(a.f - middle.f), s: 0 } : { f: 0, s: Math.sign(a.s - middle.s) }
      return enough(between(closedAlong(walls, a, b, out)(top), length), length)
    })
  })
  return { flights, landings }
}
