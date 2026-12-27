// v15 track R: a stair's handrails, flight by flight (SPEC v15 rules 10 and 11). Each rail is worked out in its flight's own
// frame, as FlightParts turns it: x climbs from the flight's foot, y is up from the stair's base, z is across, +z the
// climber's right. v55 (SPEC v55 rules 11 and 12): a handrail runs on round every landing, and "auto" follows the open sides.
import { HANDRAIL_HEIGHT } from '../../core/constants'
import type { StairFlight, StairLocal, StairPlan } from '../../core/stairs'
import type { Stair } from '../../core/types'
import { flightTreads } from './stairGeometry'

/** a handrail's square section, and its post's side, metres */
export const HANDRAIL_SECTION = 0.04
export const HANDRAIL_POST = 0.05
/** the rail sits over the stringer, this far in from the stair's edge */
export const HANDRAIL_INSET = 0.025

export type HandrailSide = 'left' | 'right'
export interface Point3 {
  x: number
  y: number
  z: number
}
/** One flight's rail on one side, from its foot to its head, in the flight's frame. */
export interface FlightRail {
  side: HandrailSide
  from: Point3
  to: Point3
  /** a post at each end, standing on the tread's nosing and up to the rail */
  posts: Point3[]
}

/** The sides a stair's handrail takes: none, one, or both (absent = none); v55: "auto" may take either. */
export function handrailSides(handrail: Stair['handrail']): HandrailSide[] {
  if (handrail === 'both' || handrail === 'auto') return ['left', 'right']
  return handrail ? [handrail] : []
}

/** The climber's left is -z, the right +z (see StairParts). */
const sideZ = (side: HandrailSide, width: number): number => (side === 'left' ? -1 : 1) * (width / 2 - HANDRAIL_INSET)

/** The rails of one straight flight: along its treads' nosings, HANDRAIL_HEIGHT above them, with a post at each end. */
export function flightRails(flight: Pick<StairFlight, 'risers' | 'bottom' | 'top' | 'going'>, width: number, sides: readonly HandrailSide[]): FlightRail[] {
  const spans = flightTreads(flight)
  if (spans.length === 0) return []
  const first = spans[0]
  const last = spans[spans.length - 1]
  return sides.map((side) => {
    const z = sideZ(side, width)
    const from = { x: first.from, y: first.top + HANDRAIL_HEIGHT, z }
    const to = { x: last.to, y: last.top + HANDRAIL_HEIGHT, z }
    return {
      side,
      from,
      to,
      posts: [
        { x: first.from, y: first.top, z },
        { x: last.to, y: last.top, z },
      ],
    }
  })
}

/** A spiral's rail is sampled at most this far apart round the post, radians. */
export const SPIRAL_SAMPLE = (10 * Math.PI) / 180

/** A rail point in the stair's own frame: f and s on plan, y up from the stair's base. */
export interface RailPoint {
  f: number
  y: number
  s: number
}
/**
 * One handrail, as one polyline the whole way up: "left" and "right" along the flights (the climber's sides, across
 * the landings too); "outer" and "inner" round a spiral (outer for any handrail, inner for "both"). Posts stand at
 * each point, from the tread up to the rail. v55: "auto" may have several on one side, one for each open part of it.
 */
export interface StairRail {
  side: 'left' | 'right' | 'outer' | 'inner'
  points: RailPoint[]
}

/** The flight's point at `along` and across `side`, in the stair's frame (as StairParts and meets place them). */
function flightPoint(flight: Pick<StairFlight, 'at' | 'along'>, along: number, side: number): RailPoint {
  const across = { f: -flight.along.s, s: flight.along.f }
  return {
    f: flight.at.f + flight.along.f * along + across.f * side,
    y: 0,
    s: flight.at.s + flight.along.s * along + across.s * side,
  }
}

/** v55: a part of a side, from and to in metres along it the way one climbs. */
export type Stretch = [number, number]

/** v55 (SPEC v55 rule 11): the open parts of a stair's sides (openSides works them out from the house). */
export interface OpenSides {
  /** each flight's two sides, open by whole steps */
  flights: Record<HandrailSide, Stretch[]>[]
  /** the outer edges of each landing, in the order a climber passes them (landingPath) */
  landings: Stretch[][][]
}

/**
 * v55: the way round the outside of landing `index`, `inset` in from its edges: from the head of the flight before it, by
 * the corner (two of them where the stair turns right round), to the foot of the next. Straight from head to foot a rail
 * crossed the landing at hand height, in the way of anyone turning on it (v26).
 */
export function landingPath(plan: StairPlan, index: number, inset: number): StairLocal[] {
  const { along } = plan.flights[index]
  const { from, to, turn, half } = plan.landings[index]
  const right = { f: -along.s, s: along.f }
  const on = (way: StairLocal, p: StairLocal) => way.f * p.f + way.s * p.s
  const at = (ahead: number, across: number): StairLocal => ({ f: along.f * ahead + right.f * across, s: along.s * ahead + right.s * across })
  const near = Math.min(on(along, from), on(along, to))
  const far = Math.max(on(along, from), on(along, to)) - inset
  const [least, most] = [Math.min(on(right, from), on(right, to)), Math.max(on(right, from), on(right, to))]
  // Turning right, the outside is the climber's left.
  const [outer, inner, sign] = turn === 'right' ? [least + inset, most, 1] : [most - inset, least, -1]
  if (!half) return [at(near, outer), at(far, outer), at(far, inner)]
  const back = inner - sign * inset
  return [at(near, outer), at(far, outer), at(far, back), at(near, back)]
}

/** One part of the way up a side: a flight, or an outer edge of a landing, and which one it is. */
interface Leg {
  flight: boolean
  index: number
  length: number
  open: readonly Stretch[]
  /** the rail's point where a stretch of it starts and where one ends, metres along it */
  start: (along: number) => RailPoint
  end: (along: number) => RailPoint
}

/** A rail's point, and where on its way it is: on which flight or landing, and whether at the very foot or head of a flight. */
interface Spot extends RailPoint {
  flight: boolean
  index: number
  end?: 'foot' | 'head'
}

/** closer than this, a stretch reaches the end of its leg */
const REACHES = 1e-6

/** A flight's side: over its nosings, from the front of a stretch's first tread to the back of its last. */
function flightLeg(flight: StairFlight, index: number, z: number, open: readonly Stretch[] | undefined): Leg {
  const spans = flightTreads(flight)
  const length = spans.length * flight.going
  const step = (along: number) => Math.round(along / flight.going)
  const start = (along: number) => {
    const { from, top } = spans[step(along)]
    return { ...flightPoint(flight, from, z), y: top + HANDRAIL_HEIGHT }
  }
  const end = (along: number) => {
    const { to, top } = spans[step(along) - 1]
    return { ...flightPoint(flight, to, z), y: top + HANDRAIL_HEIGHT }
  }
  // One step up has no tread for a rail to stand on.
  return { flight: true, index, length, open: spans.length === 0 ? [] : (open ?? [[0, length]]), start, end }
}

/** A landing's outer edges, level at its top; a stretch is measured along the edge itself, and the rail runs HANDRAIL_INSET in. */
function landingLegs(plan: StairPlan, index: number, open: readonly Stretch[][] | undefined): Leg[] {
  const [edges, path] = [landingPath(plan, index, 0), landingPath(plan, index, HANDRAIL_INSET)]
  const y = plan.landings[index].top + HANDRAIL_HEIGHT
  return path.slice(1).map((b, i) => {
    const a = path[i]
    const from = edges[i]
    const length = Math.hypot(edges[i + 1].f - from.f, edges[i + 1].s - from.s)
    const run = Math.hypot(b.f - a.f, b.s - a.s)
    const way = { f: (b.f - a.f) / run, s: (b.s - a.s) / run }
    const before = (a.f - from.f) * way.f + (a.s - from.s) * way.s
    const at = (along: number): RailPoint => {
      const t = along - before
      if (t <= REACHES) return { f: a.f, y, s: a.s }
      if (t >= run - REACHES) return { f: b.f, y, s: b.s }
      return { f: a.f + way.f * t, y, s: a.s + way.s * t }
    }
    return { flight: false, index, length, open: open?.[i] ?? [[0, length]], start: at, end: at }
  })
}

/** The rails along these legs: one goes on from leg to leg while the side stays open, and ends where it closes. */
function railsAlong(legs: readonly Leg[]): Spot[][] {
  const rails: Spot[][] = []
  let rail: Spot[] = []
  // Whether the rail being laid reaches the end of the leg before, and whether that was a landing's edge.
  let reaches = false
  let onLanding = false
  for (const leg of legs) {
    const { flight, index } = leg
    const start = (from: number): Spot => ({ ...leg.start(from), flight, index, end: flight && from <= REACHES ? 'foot' : undefined })
    for (const [from, to] of leg.open) {
      if (!reaches || from > REACHES) {
        rail = [start(from)]
        rails.push(rail)
      } else if (leg.flight) {
        // Off a landing it climbs from its last corner to the first nosing, without a level piece to the landing's end.
        if (onLanding) rail.pop()
        rail.push(start(0))
      }
      reaches = to >= leg.length - REACHES
      rail.push({ ...leg.end(to), flight, index, end: flight && reaches ? 'head' : undefined })
    }
    if (leg.open.length === 0) reaches = false
    onLanding = !leg.flight
  }
  return rails
}

/**
 * A stair's handrails in its own frame (SPEC v15 rule 10): each side runs along every flight at HANDRAIL_HEIGHT over
 * the nosings, and carries on across each landing to the next flight, so an L or U stays one rail. A spiral's rail
 * follows its outer edge, sampled every SPIRAL_SAMPLE radians, and "both" adds the inner one round the post. v55 (SPEC v55
 * rules 11 and 12): so does a stair of any number of landings, on the outside of each turn round the landing's edges and on
 * the inside straight on to the next flight, over the gap of a half turn too. "auto" runs along the `open` parts of both
 * sides (left out, all of them) and, up a flight closed on both, on the right.
 */
export function stairRails(stair: Pick<Stair, 'width' | 'handrail'>, plan: StairPlan, open?: OpenSides): StairRail[] {
  const sides = handrailSides(stair.handrail)
  if (sides.length === 0) return []
  if (plan.spiral) {
    const { post, radius, treads } = plan.spiral
    const outer = pathRound(treads, radius - HANDRAIL_INSET)
    const rails: StairRail[] = [{ side: 'outer', points: outer }]
    if (stair.handrail === 'both') rails.push({ side: 'inner', points: pathRound(treads, post + HANDRAIL_INSET) })
    return rails
  }
  return railSpots(stair, plan, open).map(({ side, spots }) => ({ side, points: spots.map(({ f, y, s }) => ({ f, y, s })) }))
}

/** The rails of a stair of flights and landings, each point with where on the way it is. */
function railSpots(stair: Pick<Stair, 'width' | 'handrail'>, plan: StairPlan, open?: OpenSides): { side: HandrailSide; spots: Spot[] }[] {
  const found = stair.handrail === 'auto' ? open : undefined
  return handrailSides(stair.handrail).flatMap((side) => {
    const z = sideZ(side, stair.width)
    const legs = plan.flights.flatMap((flight, i) => {
      const own = found?.flights[i]
      const closed = own !== undefined && own.left.length === 0 && own.right.length === 0
      const leg = flightLeg(flight, i, z, closed && side === 'right' ? undefined : own?.[side])
      // On the inside of a turn nothing lies between one flight and the next.
      const outside = plan.landings[i] !== undefined && plan.landings[i].turn !== side
      return outside ? [leg, ...landingLegs(plan, i, found?.landings[i])] : [leg]
    })
    return railsAlong(legs).map((spots) => ({ side, spots }))
  })
}

/** A post: where its middle stands, how wide it is each way, on what it stands, and how high it goes. */
export interface RailPost {
  f: number
  s: number
  wide: StairLocal
  bottom: number
  top: number
}
/** A handrail as Plain draws it: its straight pieces, from point to point, and its posts. */
export interface RailDraw {
  points: RailPoint[]
  posts: RailPost[]
  /** its pieces are cut upright where they meet, and its posts close over the cuts: a stair with a landing */
  plumb: boolean
}

/** posts nearer to each other than this are one */
const POST_GAP = 0.02
/** a post's top over the rail's upper face, so that the two never lie in one plane */
const POST_PROUD = 0.001
/** nearer than this on plan, two points of a rail that follow on each other are one post's; a stair may pass there again higher up */
const SAME_POST = 1e-6

/** A post for each point of a rail; points that follow on each other in one place have one between them. */
function postsAt(points: readonly RailPoint[]): RailPost[] {
  const posts: RailPost[] = []
  for (const { f, y, s } of points) {
    const post = posts.at(-1)
    if (!post || Math.hypot(post.f - f, post.s - s) > SAME_POST) posts.push({ f, s, wide: { f: HANDRAIL_POST, s: HANDRAIL_POST }, bottom: y - HANDRAIL_HEIGHT, top: y })
    else {
      post.bottom = Math.min(post.bottom, y - HANDRAIL_HEIGHT)
      post.top = Math.max(post.top, y)
    }
  }
  return posts
}

/** The posts of a rail cut upright: as high as the rail's upper face anywhere inside them, so that nothing sticks out over one. */
function flushPosts(points: readonly RailPoint[]): RailPost[] {
  const posts = postsAt(points)
  points.slice(1).forEach((b, i) => {
    const a = points[i]
    const run = Math.hypot(b.f - a.f, b.s - a.s)
    if (run < SAME_POST) return
    const slope = (b.y - a.y) / run
    const above = (HANDRAIL_SECTION / 2) * Math.hypot(1, slope) + POST_PROUD
    for (const [end, climbs] of [[a, slope], [b, -slope]] as const) {
      const post = posts.find((p) => Math.hypot(p.f - end.f, p.s - end.s) <= SAME_POST && end.y >= p.bottom && end.y <= p.top + HANDRAIL_POST)
      if (post) post.top = Math.max(post.top, end.y + above + Math.max(0, climbs) * (HANDRAIL_POST / 2))
    }
  })
  return posts
}

/**
 * These rails with one post for every two that stand on the same height and nearly touch, wide enough for both: where flights lie
 * side by side, or a wall ends a few centimetres from a landing's corner and one rail stops there and the next begins.
 */
function sharedPosts(rails: RailDraw[]): RailDraw[] {
  const all: RailPost[] = []
  const gap = (a: RailPost, b: RailPost, axis: 'f' | 's') => Math.abs(a[axis] - b[axis]) - (a.wide[axis] + b.wide[axis]) / 2
  return rails.map((rail) => ({
    ...rail,
    posts: rail.posts.filter((post) => {
      const near = all.find((p) => Math.abs(p.bottom - post.bottom) < SAME_POST && Math.max(gap(p, post, 'f'), gap(p, post, 's')) < POST_GAP)
      if (!near) {
        all.push(post)
        return true
      }
      const [f, s] = (['f', 's'] as const).map((axis) => {
        const low = Math.min(near[axis] - near.wide[axis] / 2, post[axis] - post.wide[axis] / 2)
        const high = Math.max(near[axis] + near.wide[axis] / 2, post[axis] + post.wide[axis] / 2)
        return { at: (low + high) / 2, wide: high - low }
      })
      Object.assign(near, { f: f.at, s: s.at, wide: { f: f.wide, s: s.wide }, top: Math.max(near.top, post.top) })
      return false
    }),
  }))
}

/**
 * v55 (SPEC v55 rule 14): `stairRails` as Plain draws them. Where the stair turns they come together in posts on the landing,
 * just inside its edges: the rail of the flight that comes up ends there at hand height over the landing, a level one runs round
 * the outside, and the next flight's starts from the same post, a step higher. `stairRails` itself, which goes slantwise from
 * the one height to the other, is what Walk keeps the walker from: it covers the same ground.
 */
export function railDraws(stair: Pick<Stair, 'width' | 'handrail'>, plan: StairPlan, open?: OpenSides): RailDraw[] {
  if (plan.spiral) return stairRails(stair, plan, open).map(({ points }) => ({ points, posts: postsAt(points), plumb: false }))
  const plumb = plan.landings.length > 0
  const rails = railSpots(stair, plan, open).map(({ spots }): RailDraw => {
    const points: RailPoint[] = []
    const put = (point: RailPoint) => {
      const last = points.at(-1)
      if (!last || Math.hypot(last.f - point.f, last.y - point.y, last.s - point.s) > SAME_POST) points.push(point)
    }
    for (const { f, y, s, flight, index, end } of spots) {
      const landing = flight ? plan.landings[end === 'foot' ? index - 1 : index] : plan.landings[index]
      if (!landing || (flight && !end)) {
        put({ f, y, s })
        continue
      }
      // Onto the landing, as far in from its edges as the rail is from the stair's.
      const within = (at: number, a: number, b: number) => Math.max(Math.min(a, b) + HANDRAIL_INSET, Math.min(Math.max(a, b) - HANDRAIL_INSET, at))
      const on = { f: within(f, landing.from.f, landing.to.f), s: within(s, landing.from.s, landing.to.s) }
      put({ ...on, y: landing.top + HANDRAIL_HEIGHT })
      if (end === 'foot') put({ ...on, y })
    }
    return { points, posts: plumb ? flushPosts(points) : postsAt(points), plumb }
  })
  // Along a few centimetres of a landing there is room for a post, and none for a rail.
  return plumb ? sharedPosts(rails.filter(({ points }) => points.length > 1)) : rails
}

/** The rail round a spiral at radius r: a point per tread and sample between, each at its tread's height. */
function pathRound(treads: { angle: number; top: number }[], r: number): RailPoint[] {
  const points: RailPoint[] = []
  treads.forEach((tread, i) => {
    const next = treads[i + 1]
    const steps = next ? Math.max(1, Math.ceil(Math.abs(next.angle - tread.angle) / SPIRAL_SAMPLE)) : 1
    const count = next ? steps : 1
    for (let k = 0; k < count; k++) {
      const t = k / steps
      const angle = tread.angle + (next ? (next.angle - tread.angle) * t : 0)
      const top = tread.top + (next ? (next.top - tread.top) * t : 0)
      points.push({ f: r * Math.cos(angle), y: top + HANDRAIL_HEIGHT, s: r * Math.sin(angle) })
    }
  })
  return points
}
