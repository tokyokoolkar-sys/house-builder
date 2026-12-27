// v55 (SPEC v55 rules 11, 12 and 19): a styled stair's handrails as legs and joints: along its flights, round the outside of its
// landings and across the inside of a turn, where they run before v55 too (stairs/handrails), with a joint wherever one ends,
// turns or changes its height. In the stair's own frame: x the way it climbs, z to the climber's right.
import { HANDRAIL_HEIGHT } from '../../core/constants'
import type { StairLocal, StairPlan } from '../../core/stairs'
import type { Stair } from '../../core/types'
import { handrailSides, landingPath, type HandrailSide, type OpenSides, type Stretch } from '../stairs/handrails'
import { flightLength, lengthOf, nosingAt, plateAt, stepAt, wallAhead, type FlightShape, type Ground, type Joint, type Leg, type Railing, type WallBody } from './legs'
import { between, dot, plus, rightOf, wayTo, type P2 } from './parts'
import { BRACKET, flightDeep, type StyleSizes } from './sizes'

/** What the steps and landings under a railing must know of it (stairBody). */
export interface SideMark {
  /** no wall stands beside it */
  open: boolean
  /** the style's own bars, panes or wall stand there */
  railed: boolean
}
export interface FlightMarks {
  left: SideMark
  right: SideMark
}
export interface StairMarks {
  flights: FlightMarks[]
  /** the outer edges of each landing, in landingPath's order */
  edges: SideMark[][]
  /** what joins two flights across the inside of each landing's turn, on the landing or, at a close one, 'between' the flights */
  inner: ('none' | 'corner' | 'link' | 'between')[]
  /** the sides with a post on the floor in front of the first step, and with one on the last */
  foot: HandrailSide[]
  head: HandrailSide[]
}
export interface StairRailing extends Railing {
  marks: StairMarks
}

const EPS = 1e-6
/** brackets stand at most this far apart along a rail on a wall */
const BRACKETS = 0.9
/** a wall across a rail's end is looked for this far past it: as far as a wall may stand from the side it closes, and a little */
const TO_WALL = 0.17

/** Glass across the inside of a half turn: how far in on the landing it stands, and how far before it the flights' panes end */
const LINK_IN = 0.012
const LINK_CLEAR = 0.016
/** a half turn with less than this between its two flights is a close one */
const CLOSE = 0.02

const p2 = ({ f, s }: StairLocal): P2 => ({ x: f, z: s })

export function flightShapes(plan: StairPlan): FlightShape[] {
  return plan.flights.map((flight) => ({
    at: p2(flight.at),
    along: p2(flight.along),
    going: flight.going,
    rise: (flight.top - flight.bottom) / flight.risers,
    treads: flight.risers - 1,
    bottom: flight.bottom,
  }))
}

/** One part of the way up a side: a flight, or an outer edge of a landing; `d` is metres along it. */
interface Element {
  kind: 'flight' | 'edge'
  index: number
  length: number
  at: (d: number) => P2
  y: (d: number) => number
  ground: (d: number) => Ground
  runs: { from: number; to: number; held: Leg['held'] }[]
}

/** a leg's own places for its pane so far */
const own = ({ pane }: Leg) => (pane === 'none' ? undefined : pane)

/** The stretches with a rail under this choice: the open ones, and where a hand put a handrail beside a wall those on the wall. */
function runsOf(open: readonly Stretch[] | undefined, length: number, byHand: boolean): Element['runs'] {
  if (!open) return [{ from: 0, to: length, held: 'open' }]
  const runs: Element['runs'] = []
  let done = 0
  for (const [from, to] of open) {
    if (byHand && from - done > 0.02) runs.push({ from: done, to: from, held: 'wall' })
    runs.push({ from, to, held: 'open' })
    done = to
  }
  if (byHand && length - done > 0.02) runs.push({ from: done, to: length, held: 'wall' })
  return runs
}

export function stairLegs(plan: StairPlan, handrail: Stair['handrail'], open: OpenSides | undefined, walls: readonly WallBody[], sizes: StyleSizes): StairRailing {
  const flights = flightShapes(plan)
  const inset = sizes.band / 2
  const half = plan.width / 2
  const legs: Leg[] = []
  const joints: Joint[] = []
  const marks: StairMarks = {
    flights: flights.map((_, i) => {
      const mark = (side: HandrailSide): SideMark => ({ open: open === undefined || open.flights[i][side].length > 0, railed: false })
      return { left: mark('left'), right: mark('right') }
    }),
    edges: plan.landings.map(({ half: whole }, i) => Array.from({ length: whole ? 3 : 2 }, (_, e) => ({ open: open === undefined || open.landings[i][e].length > 0, railed: false }))),
    inner: plan.landings.map(() => 'none'),
    foot: [],
    head: [],
  }
  const byHand = handrail !== 'auto'

  for (const side of handrailSides(handrail)) {
    const sign = side === 'right' ? 1 : -1
    const elements: Element[] = []
    flights.forEach((flight, i) => {
      const own = open?.flights[i]
      const between2 = !byHand && own !== undefined && own.left.length === 0 && own.right.length === 0
      const length = flightLength(flight)
      const right = rightOf(flight.along)
      const runs = between2 && side === 'right' ? [{ from: 0, to: length, held: 'wall' as const }] : runsOf(own?.[side], length, byHand)
      // One step up has no board for a rail to stand on.
      elements.push({
        kind: 'flight',
        index: i,
        length,
        at: (d) => plus(plus(flight.at, flight.along, d), right, sign * (half - inset)),
        y: (d) => nosingAt(flight, d) + HANDRAIL_HEIGHT,
        ground: (from) => ({ kind: 'steps', flight, from }),
        runs: length < EPS ? [] : runs,
      })
      const landing = plan.landings[i]
      if (!landing || landing.turn === side) return
      const path = landingPath(plan, i, 0).map(p2)
      path.slice(1).forEach((b, e) => {
        const a = path[e]
        const dir = wayTo(a, b)
        const long = between(a, b)
        elements.push({
          kind: 'edge',
          index: e,
          length: long,
          at: (d) => plus(plus(a, dir, d), rightOf(dir), -sign * inset),
          y: () => landing.top + HANDRAIL_HEIGHT,
          ground: () => ({ kind: 'landing', y: landing.top }),
          runs: runsOf(open?.landings[i][e], long, byHand),
        })
        if (elements.at(-1)!.runs.some(({ held }) => held === 'open')) marks.edges[i][e].railed = true
      })
    })

    /** The run laid last: its leg, where it starts, and whether it reaches the end of its element. */
    let last: { leg: number; element: Element; at: number; from: number; to: number } | null = null
    const stands = (...helds: Leg['held'][]) => sizes.post !== undefined && helds.includes('open')
    const lay = (leg: number, element: Element, from: number, to: number) => {
      legs[leg] = { ...legs[leg], line: [element.at(from), element.at(to)], y: [element.y(from), element.y(to)], on: element.ground(from) }
    }
    const standing = (element: Element, d: number): Pick<Joint, 'on' | 'stand'> => {
      const ground = element.ground(d)
      if (ground.kind !== 'steps') return { on: 'landing', stand: ground.y }
      return { on: 'step', stand: stepAt(ground.flight, d) }
    }
    /** An end in the open: at a wall's face when one stands across it, else where a post or the rail's own end fits. */
    const finish = (end: 0 | 1) => {
      if (!last) return
      const { leg, element, from, to } = last
      const { held } = legs[leg]
      const [d, back] = end === 0 ? [from, Math.min(0.1, (to - from) / 2)] : [to, -Math.min(0.1, (to - from) / 2)]
      const inside = element.at(d + back)
      const way = wayTo(inside, element.at(d))
      const plate = plateAt(legs[leg], sizes, element.y(d + back), (element.y(d) - element.y(d + back)) / Math.abs(back))
      const hit = wallAhead(walls, inside, way, Math.abs(back) + inset + TO_WALL, element.y(d) - 0.02, plate)
      if (hit) {
        const at = d + back - Math.sign(back) * hit.d
        if (end === 0) last.from = at
        else last.to = at
        lay(leg, element, last.from, last.to)
        joints.push({ kind: 'wall', ends: [{ leg, end }], ...standing(element, d), cover: [], face: hit.face, owner: 'stair' })
        return
      }
      const joint: Joint = { kind: 'end', ends: [{ leg, end }], ...standing(element, d), cover: [], owner: 'stair' }
      if (end === 0 && element.kind === 'flight' && element.index === 0 && d < inset + EPS) {
        joint.on = 'floor'
        joint.stand = 0
        if (stands(held)) marks.foot.push(side)
      }
      if (end === 1 && element.kind === 'flight' && element.index === flights.length - 1 && d > element.length - inset - EPS && stands(held)) marks.head.push(side)
      joints.push(joint)
    }

    elements.forEach((element, n) => {
      const before = elements[n - 1]
      for (const run of element.runs) {
        const { held } = run
        const leg = legs.length
        const room = held === 'wall' ? sizes.rail.width / 2 : sizes.post ? inset : 0
        let from = run.from + room
        const to = run.to - room
        const same = last !== null && last.element === element && Math.abs(last.at - run.from) < EPS
        const next = last !== null && last.element === before && last.at >= before.length - EPS && run.from < EPS
        legs.push({ line: [], y: [0, 0], on: element.ground(0), held, out: sign, owner: 'stair' })
        if (last && (same || next)) {
          const prior = legs[last.leg].held
          const post = stands(prior, held)
          let ends: number
          const joint: Omit<Joint, 'ends' | 'stand' | 'on'> = { kind: 'meet', cover: [], owner: 'stair' }
          let [link, close] = [false, false]
          if (same) {
            from = run.from + (post ? (prior === 'open' ? -inset : inset) : 0)
            ends = from
          } else if (before.kind === 'flight' && element.kind === 'edge') {
            // On the landing, which starts where the flight ends.
            from = post ? inset : 0
            ends = before.length + from
          } else if (before.kind === 'edge' && element.kind === 'edge') {
            from = inset
            ends = before.length - inset
          } else if (before.kind === 'edge') {
            from = -inset
            ends = before.length - inset
          } else {
            // Across the inside of a turn: on the landing's corner, or at a half turn on both sides of the well. Glass stands on
            // the landing's edge there: hanging beside it as elsewhere it would leave a slot in the landing. Without a well it
            // all stands back between the two flights, for on the landing it would be in the way of whoever turns there.
            link = plan.landings[before.index].half
            const [one, two] = [flights[before.index], flights[before.index + 1]]
            close = link && between(plus(one.at, one.along, before.length), two.at) - plan.width < CLOSE
            const on = close ? -(sizes.pane ? sizes.rail.width / 2 + 0.002 : inset) : link && sizes.pane ? LINK_IN : inset
            from = -on
            ends = before.length + on
            if (prior === 'open' || held === 'open') marks.inner[before.index] = close ? 'between' : link ? 'link' : 'corner'
          }
          last.to = ends
          lay(last.leg, last.element, last.from, ends)
          const on = same ? standing(element, from) : close ? standing(before, ends) : { on: 'landing' as const, stand: before.kind === 'edge' ? legs[last.leg].y[1] - HANDRAIL_HEIGHT : flights[element.kind === 'flight' ? element.index : before.index + 1].bottom }
          // Plaster's block ends where the next flight's underside is: the wall under it is each flight's own.
          if (close && sizes.wall) on.stand = nosingAt(flights[before.index + 1], sizes.band) - flightDeep(flights[before.index + 1].rise, sizes.thick)
          const [arrive, leave] = [last.element.at(ends), element.at(from)]
          if (link && !(sizes.wall || (sizes.post && between(arrive, leave) < 1.9 * sizes.post.size))) {
            // A short level rail from the one flight's side to the other's.
            const { along } = flights[before.index]
            const level = { on: { kind: 'landing', y: on.stand }, held: 'open', owner: 'stair' } as const
            let up = last.leg
            let y = last.element.y(ends)
            if (sizes.pane) {
              // The rail that comes up lies level for its last few centimetres: only two level ones can be cut on each other.
              const turn = ends - sizes.rail.width / 2 - 0.004
              lay(last.leg, last.element, last.from, turn)
              y = last.element.y(turn)
              legs[last.leg].pane = { ...own(legs[last.leg]), 1: turn - ends + LINK_CLEAR }
              up = legs.push({ ...level, line: [last.element.at(turn), arrive], y: [y, y], out: sign, pane: 'none' }) - 1
              joints.push({ ...joint, ...on, ends: [{ leg: last.leg, end: 1 }, { leg: up, end: 0 }] })
              legs[leg].pane = { 0: LINK_CLEAR }
            }
            // Its pane covers the ends of the other two.
            const cover = sizes.pane && { pane: { 0: -sizes.pane / 2, 1: -sizes.pane / 2, sunk: true as const } }
            const across = legs.push({ ...level, line: [arrive, leave], y: [y, y], out: dot(rightOf(wayTo(arrive, leave)), along) < 0 ? 1 : -1, ...cover }) - 1
            joints.push({ ...joint, ...on, ends: [{ leg: up, end: 1 }, { leg: across, end: 0 }] }, { ...joint, ...on, ends: [{ leg: across, end: 1 }, { leg, end: 0 }] })
          } else {
            joints.push({ ...joint, ...on, ends: [{ leg: last.leg, end: 1 }, { leg, end: 0 }] })
          }
          last = { leg, element, at: run.to, from, to }
          lay(leg, element, from, to)
        } else {
          finish(1)
          last = { leg, element, at: run.to, from, to }
          lay(leg, element, from, to)
          finish(0)
        }
        if (held === 'open' && element.kind === 'flight') marks.flights[element.index][side].railed = true
      }
    })
    finish(1)
  }

  for (const leg of legs) {
    if (leg.held !== 'wall') continue
    const length = lengthOf(leg.line)
    const edge = Math.min(0.15, length / 4)
    const count = Math.max(2, Math.ceil((length - 2 * edge) / BRACKETS) + 1)
    const dir = wayTo(leg.line[0], leg.line[1])
    const outward = plus({ x: 0, z: 0 }, rightOf(dir), leg.out)
    /** The wall beside the rail there, for something this wide and as far under the rail's top as `low` to `high`. */
    const beside = (d: number, half: number, low: number, high: number, on = walls) => {
      const top = leg.y[0] + ((leg.y[1] - leg.y[0]) * d) / length
      return wallAhead(on, plus(leg.line[0], dir, d), outward, inset + TO_WALL, top - 0.08, { half, low: top - low, high: top - high, climb: 0 })
    }
    const arm = sizes.rail.height + BRACKET.drop
    leg.brackets = Array.from({ length: count }, (_, i) => edge + ((length - 2 * edge) * i) / (count - 1)).flatMap((d) => {
      const hit = beside(d, BRACKET.plate, arm + BRACKET.plate, arm - BRACKET.plate)
      return hit ? [{ d, reach: hit.d }] : []
    })
    // Where it ends it turns back to the wall, but not into a doorway.
    const whole = walls.map((wall) => ({ ...wall, holes: undefined }))
    for (const end of [0, 1] as const) {
      const half = sizes.rail.width / 2
      const at = [end === 0 ? half : length - half, half, sizes.rail.height, 0] as const
      if (beside(...at, whole) && !beside(...at)) leg.bare = { ...leg.bare, [end]: true }
    }
  }
  return { legs, joints, marks }
}
