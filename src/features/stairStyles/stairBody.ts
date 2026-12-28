// v55 (SPEC v55 rules 17 to 20): the steps, sides and landings of a styled stair. White classic, Glass and Plaster have a closed
// body in one piece under wooden boards, so nothing can stand open between a riser, a side and the underside; Steel and wood has
// boards between two plates. In the stair's own frame.
import type { StairPlan } from '../../core/stairs'
import { flightLength, type FlightShape } from './legs'
import { dot, place, plus, rightOf, type P2, type Part } from './parts'
import { boxedFor, flightDeep, LANDING_DEEP, landingLow, type StyleSizes } from './sizes'
import { flightShapes, type FlightMarks, type SideMark, type StairMarks } from './stairLegs'

/** how far a closed side stands back under the boards' ends, where no wall is */
const RELIEF = 0.012
/** Glass: from the pane to the boards beside it */
const TO_PANE = 0.01
/** the board on the edge of the hole (`edgeBoards`), which the front of the last step up ends on */
const EDGE_BOARD = 0.02
/** the last step up: a riser's board at the edge of the floor upstairs */
const RISER = 0.018
/** Steel and wood: the plates at the sides, and how far they stand over the line of the steps' fronts */
const PLATE = 0.012
const PLATE_OVER = 0.03
/** what a post on a landing's inner corner goes on under the landing */
const DROP = 0.05

/** How far in from the outline the body ends on this side, and the boards on it. */
function insets(mark: SideMark, sizes: StyleSizes): { body: number; board: number } {
  if (sizes.style === 'steelWood') return { body: PLATE, board: PLATE }
  if (mark.railed && sizes.pane) return { body: sizes.band, board: Math.min(sizes.band - RELIEF, sizes.band / 2 + sizes.pane / 2 + TO_PANE) }
  // Into the wall beside it, so that no slit lies between the two.
  if (mark.railed && sizes.wall) return { body: sizes.band / 2 + sizes.wall / 2 - 0.005, board: sizes.band / 2 + sizes.wall / 2 - 0.005 }
  return { body: mark.open ? RELIEF : 0, board: 0 }
}

/** from the outline to the inner and the back face of a post that stands at its edge */
const postDepth = ({ post, band }: StyleSizes): number => (post ? band / 2 + post.size / 2 : 0)

/** The side view of a flight's body, from `from` metres along it, in metres over its foot. */
function bodyOutline(flight: FlightShape, from: number, thick: number, last: boolean): [number, number][] {
  const { going, rise, treads, bottom } = flight
  const length = flightLength(flight)
  const deep = flightDeep(rise, thick)
  const top: [number, number][] = []
  for (let k = 0; k < treads; k++) {
    const y = (k + 1) * rise - thick
    const end = last && k === treads - 1 ? length - RISER : (k + 1) * going
    if (end <= from) continue
    top.push([Math.max(from, k * going), y], [end, y])
  }
  if (last) top.push([length - RISER, (treads + 1) * rise - thick], [length, (treads + 1) * rise - thick])
  const low = (x: number) => rise + (x * rise) / going - deep
  // A box on the floor as far as its underside is low, open behind that.
  const boxed = boxedFor(flight, thick)
  if (boxed <= from + 1e-6) return [...top, [length, low(length)], [from, low(from)]]
  return boxed < length - 1e-6 ? [...top, [length, low(length)], [boxed, low(boxed)], [boxed, -bottom], [from, -bottom]] : [...top, [length, -bottom], [from, -bottom]]
}

/** A steel plate beside a flight: from the underside to a little over the steps' fronts, ending with the floor upstairs. */
function plateOutline(flight: FlightShape, thick: number, nose: number, last: boolean): [number, number][] {
  const { going, rise, treads } = flight
  const length = flightLength(flight)
  const slope = rise / going
  const deep = flightDeep(rise, thick)
  const top = (treads + 1) * rise
  const points: [number, number][] = [[0, rise + PLATE_OVER]]
  if (last) points.push([Math.max(0, length - PLATE_OVER / slope), top], [length, top])
  else points.push([length, top + PLATE_OVER])
  const lifts = (deep - rise) / slope
  // From a landing it starts under the first step's front, which else stood out past it.
  if (flight.bottom > 0) points.push([length, top - deep], [0, rise - deep], [-nose, rise - deep], [-nose, rise + PLATE_OVER - nose * slope])
  else if (lifts < length) points.push([length, top - deep], [lifts, 0], [0, 0])
  else points.push([length, 0], [0, 0])
  return points
}

interface Head {
  /** how far the floor upstairs lies over the stair's top */
  lift: number
}

/** `posted`: the side, 1 the right, where it starts beside a post that stands between it and the flight before; 0: neither. */
function flightParts(flight: FlightShape, width: number, marks: FlightMarks, posted: -1 | 0 | 1, ends: { first: boolean; last: boolean }, stairMarks: StairMarks, sizes: StyleSizes, { lift }: Head): Part[] {
  const { at, along, going, rise, treads, bottom } = flight
  if (treads === 0) return []
  const { thick, nose } = sizes
  const steel = sizes.style === 'steelWood'
  const right = rightOf(along)
  const half = width / 2
  const [left, other] = [insets(marks.left, sizes), insets(marks.right, sizes)]
  const parts: Part[] = []
  /** the middle and the width of what lies between two insets */
  const span = (a: number, b: number) => ({ off: (a - b) / 2, wide: width - a - b })
  const on = (x: number, off: number): P2 => plus(plus(at, along, x), right, off)
  const depth = postDepth(sizes)
  const foot = { left: ends.first && stairMarks.foot.includes('left'), right: ends.first && stairMarks.foot.includes('right') }
  const head = { left: ends.last && stairMarks.head.includes('left'), right: ends.last && stairMarks.head.includes('right') }
  const notched = foot.left || foot.right
  const riser = steel ? PLATE : RISER

  const board = span(left.board, other.board)
  for (let k = 0; k < treads; k++) {
    // The riser stands on the last step, over its back.
    const back = (k + 1) * going - (ends.last && k === treads - 1 ? riser / 2 : 0)
    const y = bottom + (k + 1) * rise
    if (k > 0 || !notched) {
      parts.push({ kind: 'nose', of: 'wood', at: place(on(k * going - nose, board.off), y, along), size: [back - k * going + nose, thick, board.wide] })
      continue
    }
    // The posts stand on the floor in the first step's corners: its front runs between them, the rest behind them.
    const front = span(foot.left ? depth : left.board, foot.right ? depth : other.board)
    parts.push({ kind: 'nose', of: 'wood', at: place(on(-nose, front.off), y, along), size: [depth + nose, thick, front.wide] })
    const [a, b] = [board.off - board.wide / 2, board.off + board.wide / 2]
    parts.push({ kind: 'flat', of: 'wood', outline: [on(depth, a), on(back, a), on(back, b), on(depth, b)], top: y, thick, grain: along.x ? 'z' : 'x' })
  }

  if (steel) {
    // Beside a post between two flights it starts with the step: the landing is clear there.
    for (const sign of [-1, 1]) parts.push({ kind: 'prism', of: 'frame', at: place(on(0, sign * (half - PLATE / 2)), bottom, along), outline: plateOutline(flight, thick, sign === posted ? 0 : nose, ends.last), width: PLATE })
  } else {
    const body = span(left.body, other.body)
    parts.push({ kind: 'prism', of: 'frame', at: place(on(0, body.off), bottom, along), outline: bodyOutline(flight, notched ? depth : 0, thick, ends.last), width: body.wide })
    if (notched) {
      const front = span(foot.left ? depth : left.body, foot.right ? depth : other.body)
      parts.push({ kind: 'box', of: 'frame', at: place(on(depth / 2, front.off), bottom + (rise - thick) / 2, along), size: [depth, rise - thick, front.wide] })
    }
  }
  if (ends.last) {
    // The last step up: a board on the floor's edge, and over it a front of the steps' wood between the posts.
    const length = flightLength(flight)
    const top = bottom + (treads + 1) * rise
    if (steel) parts.push({ kind: 'box', of: 'frame', at: place(on(length - PLATE / 2, 0), top - (rise + thick) / 2, along), size: [PLATE, rise - thick, width - 2 * PLATE] })
    // Past a pane, which goes down through it, to the board on the edge of the hole.
    const front = (post: boolean, mark: SideMark, board: number) => (post ? depth : mark.railed && sizes.pane ? EDGE_BOARD : board)
    const edge = span(front(head.left, marks.left, left.board), front(head.right, marks.right, other.board))
    parts.push({ kind: 'nose', of: 'wood', at: place(on(length - riser - nose, edge.off), top + lift, along), size: [riser + nose, thick + lift, edge.wide] })
  } else {
    // Where it comes to a landing, that has a rounded front as the steps have.
    parts.push({ kind: 'nose', of: 'wood', at: place(on(flightLength(flight) - nose, board.off), bottom + (treads + 1) * rise, along), size: [nose, thick, board.wide] })
  }
  return parts
}

/** A landing's board and the block under it, back from every railed edge as the flights are, and open where a post goes through. */
function landingParts(plan: StairPlan, index: number, flight: FlightShape, marks: StairMarks, sizes: StyleSizes): Part[] {
  const landing = plan.landings[index]
  const { width } = plan
  const wide = Math.max(Math.abs(landing.to.f - landing.from.f), Math.abs(landing.to.s - landing.from.s))
  const full = landing.half ? wide : width
  const turn = landing.turn === 'right' ? 1 : -1
  const { along } = flight
  const inward = { x: rightOf(along).x * turn, z: rightOf(along).z * turn }
  const head = plus(plus(flight.at, along, flightLength(flight)), inward, -width / 2)
  /** `p` metres on from the flight's head, `q` metres in from the outer side */
  const at = (p: number, q: number): P2 => plus(plus(head, along, p), inward, q)
  const edges = marks.edges[index]
  const steel = sizes.style === 'steelWood'
  const inner = marks.inner[index]
  const parts: Part[] = []

  const outline = (which: 'body' | 'board'): P2[] => {
    const [side, far, back] = [0, 1, 2].map((e) => (edges[e] ? insets(edges[e], sizes)[which] : 0))
    // Where the railing of the turn's inside stands (Glass's at a half turn stands on the landing, which is whole there): a post's own size at the corner, the pane's or the wall's band.
    const railed = { open: true, railed: true }
    const cut = inner === 'none' || inner === 'between' ? 0 : sizes.post ? postDepth(sizes) : insets(railed, sizes)[which]
    // Under the next flight Plaster's block goes on in one face.
    const set = which === 'body' && sizes.wall ? (sizes.band - sizes.wall) / 2 : 0
    const line = [at(0, side)]
    if (inner === 'corner') line.push(at(0, full - cut), at(cut, full - cut), at(cut, full - set), at(width - far, full - set))
    else if (inner === 'link' && sizes.wall) line.push(at(0, width - cut), at(cut, width - cut), at(cut, full - width + cut), at(set, full - width + cut), at(set, full - back), at(width - far, full - back))
    else line.push(at(0, full - back), at(width - far, full - back))
    line.push(at(width - far, side))
    return line
  }
  const { thick } = sizes
  const grain = (full > width) === (along.x !== 0) ? 'z' : 'x'
  parts.push({ kind: 'flat', of: 'wood', outline: outline('board'), top: landing.top, thick, grain })
  parts.push({ kind: 'flat', of: 'frame', outline: outline('body'), top: landing.top - thick, thick: landing.top - thick - (steel ? landing.top - LANDING_DEEP : landingLow(landing.top)), grain })
  if (inner === 'corner' && sizes.post) {
    // The post goes on through the landing, and a little under it, in the corner left open for it; to the floor where the block does.
    const cut = postDepth(sizes)
    const down = !steel && landingLow(landing.top) === 0 ? landing.top : Math.min(landing.top, LANDING_DEEP + DROP)
    parts.push({ kind: 'box', of: 'frame', at: place(at(cut / 2, full - cut / 2), landing.top - down / 2, along), size: [cut, down, cut], bevel: 0.003 })
  }
  if (steel) {
    const corners = [at(0, 0), at(width, 0), at(width, full), ...(landing.half ? [at(0, full)] : [])]
    corners.slice(1).forEach((b, i) => {
      const a = corners[i]
      const dir = { x: Math.sign(b.x - a.x), z: Math.sign(b.z - a.z) }
      const length = Math.abs(b.x - a.x) + Math.abs(b.z - a.z)
      const inside = dot(rightOf(dir), { x: at(width / 2, full / 2).x - a.x, z: at(width / 2, full / 2).z - a.z }) > 0 ? 1 : -1
      const middle = plus(a, rightOf(dir), (inside * PLATE) / 2)
      const deep = LANDING_DEEP
      // Cut on each other at the corners.
      const skew = [i > 0 ? inside : 0, i < corners.length - 2 ? -inside : 0] as [number, number]
      const [s, t] = [i > 0 ? PLATE / 2 : 0, i < corners.length - 2 ? PLATE / 2 : 0]
      parts.push({ kind: 'slab', of: 'frame', at: place(plus(middle, dir, s), landing.top - deep, dir), length: length - s - t, foot: [0, 0], head: [deep + PLATE_OVER, deep + PLATE_OVER], thick: PLATE, skew, from: 0 })
    })
  }
  return parts
}

export function bodyParts(plan: StairPlan, marks: StairMarks, sizes: StyleSizes, head: Head): Part[] {
  const flights = flightShapes(plan)
  return [
    ...flights.flatMap((flight, i) => flightParts(flight, plan.width, marks.flights[i], marks.inner[i - 1] === 'between' ? (plan.landings[i - 1].turn === 'right' ? 1 : -1) : 0, { first: i === 0, last: i === flights.length - 1 }, marks, sizes, head)),
    ...plan.landings.flatMap((_, i) => landingParts(plan, i, flights[i], marks, sizes)),
  ]
}
