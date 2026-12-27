// v55 (SPEC v55 rules 17, 19 and 20): what stands at a joint, worked out from what meets there, for every style and every place
// alike: a post, a mitre, a short upright piece of the handrail, a plastered block, or nothing where a rail ends on a wall. And
// how far from the joint each leg's rail and what is under it begin.
import { between, dot, plus, rightOf, type P2 } from './parts'
import { endView, mitre, sizesAlong, type End, type EndView, type Joint, type Railing } from './legs'
import { WALL_PLATE, type StyleSizes } from './sizes'

/** An upright box's outline on plan: its middle, the way it is turned and half its size along that and across it. */
export interface Spot {
  middle: P2
  dir: P2
  half: [number, number]
}

export type Form =
  | { form: 'post'; spot: Spot; foot: number; top: number }
  /** the legs run into each other, cut halfway */
  | { form: 'mitre' }
  /** Glass, and a rail on a wall: two heights joined by an upright piece of the handrail */
  | { form: 'upright'; spot: Spot; foot: number; top: number }
  /** Plaster: a block of wall with a cap */
  | { form: 'block'; spot: Spot; cap: Spot; foot: number; top: number }
  /** a rail held on a wall turns to it at its end */
  | { form: 'return'; spot: Spot; top: number; view: EndView }
  | { form: 'open' }
  | { form: 'wall' }

/** Where one leg's parts begin at a joint, metres into the leg. */
export interface Start {
  rail: number
  skew: number
  /** the infill: bars, pane or plaster */
  fill: number
  /** the infill ends against the joint square, or is cut as the rail is */
  fillSkew: number
}

/** how far a post's top is over the highest rail that ends in it */
const OVER = 0.025
/** how far a stair's post stands out beside a rail of the railing upstairs that ends in it */
export const POST_ROUND = 0.005
/** how far a post goes past the end of the hole's edge it covers */
const COVER = 0.003
/** Glass: what a pane leaves at a corner so that 10 mm lie between the two, at a joint in one line, at a wall (clear of the plate there) and at an open end */
const CORNER_GAP = 0.0131
const LINE_GAP = 0.005
const WALL_GAP = WALL_PLATE.deep + 0.002
const END_GAP = 0.02
/** Plaster: how far the wooden top stands out over the wall's end */
const LIP = 0.015

const together = (a: P2, b: P2) => between(a, b) < 1e-4

/** A point a post covers: half a size round it, or, with a way, only across that: a rail that ends there needs no more. */
interface Covered {
  at: P2
  half: number
  way?: P2
}

/** The box, turned with the first of them, round these points. */
function spotRound(dir: P2, points: readonly Covered[]): Spot {
  const right = rightOf(dir)
  const from = points[0].at
  let [a0, a1, b0, b1] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const { at, half, way } of points) {
    const off = { x: at.x - from.x, z: at.z - from.z }
    const [a, b] = [dot(off, dir), dot(off, right)]
    const [along, across] = way ? [half * Math.abs(dot(rightOf(way), dir)), half * Math.abs(dot(rightOf(way), right))] : [half, half]
    a0 = Math.min(a0, a - along)
    a1 = Math.max(a1, a + along)
    b0 = Math.min(b0, b - across)
    b1 = Math.max(b1, b + across)
  }
  return { middle: plus(plus(from, dir, (a0 + a1) / 2), right, (b0 + b1) / 2), dir, half: [(a1 - a0) / 2, (b1 - b0) / 2] }
}

/** How far from `at` one leaves the box going `way`; 0 from outside it. */
export function leaves({ middle, dir, half }: Spot, at: P2, way: P2): number {
  const off = { x: at.x - middle.x, z: at.z - middle.z }
  let out = Infinity
  for (const [axis, size] of [
    [dir, half[0]],
    [rightOf(dir), half[1]],
  ] as const) {
    const [from, speed] = [dot(off, axis), dot(way, axis)]
    if (Math.abs(from) > size + 1e-9) return 0
    if (Math.abs(speed) > 1e-9) out = Math.min(out, ((speed > 0 ? size : -size) - from) / speed)
  }
  return Math.max(0, out)
}

/** Whether two ends run into each other as one rail: at one point and height, as wide, and level unless they go straight on. */
function runsOn([one, two]: readonly EndView[]): boolean {
  if (one.leg.sizes !== two.leg.sizes || !together(one.at, two.at) || Math.abs(one.y - two.y) > 1e-4) return false
  return (Math.abs(one.climb) < 1e-6 && Math.abs(two.climb) < 1e-6) || dot(one.into, two.into) < -0.9999
}

export function formOf(railing: Railing, joint: Joint, sizes: (owner: 'stair' | 'hole') => StyleSizes): Form {
  if (joint.kind === 'wall') return { form: 'wall' }
  const views = joint.ends.map((end) => endView(railing, end))
  const [first] = views
  const own = sizes(joint.owner)
  const held = views.every(({ leg }) => leg.held === 'wall')
  // The railing upstairs is a guest in a stair's post: that covers its rail across, and does not grow into the way up beside it.
  const covered = (view: EndView, half: number): Covered => ({ at: view.at, half, ...(view.leg.owner === joint.owner ? {} : { way: view.into }) })
  const round = (half: (view: EndView) => number, cover = 0) => spotRound(first.into, [...views.map((view) => covered(view, half(view))), ...joint.cover.map((at) => ({ at, half: cover }))])
  const railAt = (view: EndView, d: number) => view.y + view.climb * d
  if (own.post && !held) {
    const { size } = own.post
    const spot = round((view) => (view.leg.owner === joint.owner || view.leg.sizes ? size / 2 : sizes(view.leg.owner).rail.width / 2 + POST_ROUND), COVER)
    const top = Math.max(...views.map((view) => Math.max(view.y, railAt(view, leaves(spot, view.at, view.into)))))
    return { form: 'post', spot, foot: joint.stand, top: top + OVER }
  }
  if (views.length === 2 && runsOn(views)) return { form: 'mitre' }
  if (own.wall && !held) {
    if (joint.kind === 'end') return { form: 'open' }
    const spot = round((view) => sizesAlong(view.leg, sizes).wall! / 2, COVER)
    const cap = round((view) => sizesAlong(view.leg, sizes).rail.width / 2, COVER + LIP)
    const top = Math.max(...views.map((view) => railAt(view, leaves(cap, view.at, view.into))))
    return { form: 'block', spot, cap, foot: joint.stand, top }
  }
  const spot = round((view) => sizesAlong(view.leg, sizes).rail.width / 2)
  if (views.length === 1) {
    if (held) return { form: 'return', spot, top: railAt(first, spot.half[0]), view: first }
    return { form: 'open' }
  }
  const tops = views.map((view) => railAt(view, leaves(spot, view.at, view.into)))
  return { form: 'upright', spot, foot: Math.min(...tops.map((top, i) => top - sizesAlong(views[i].leg, sizes).rail.height)), top: Math.max(...tops) }
}

export function startOf(railing: Railing, joint: Joint, form: Form, end: End, sizes: StyleSizes): Start {
  const view = endView(railing, end)
  const { at, into } = view
  const other = joint.ends.length === 2 ? endView(railing, joint.ends[joint.ends[0].leg === end.leg && joint.ends[0].end === end.end ? 1 : 0]) : null
  // A leg's parts are cut across the way its line runs, which is out of the joint at its start and into it at its end.
  const way = end.end === 0 ? into : { x: -into.x, z: -into.z }
  const skew = other && runsOn([view, other]) ? mitre(way, into, other.into) : 0
  const straight = other !== null && dot(into, other.into) < -0.9999
  const paneGap = joint.ends.length === 1 ? END_GAP : straight ? LINE_GAP : CORNER_GAP
  switch (form.form) {
    case 'post':
      // Two level rails are cut on each other inside the post: at a sharp corner they would else lie in one another beside it.
      return { rail: 0, skew, fill: leaves(form.spot, at, into), fillSkew: 0 }
    case 'mitre':
      return { rail: 0, skew, fill: sizes.pane ? paneGap : 0, fillSkew: sizes.pane ? 0 : skew }
    case 'upright':
    case 'return': {
      const out = leaves(form.spot, at, into)
      return { rail: out, skew: 0, fill: sizes.pane ? paneGap : out, fillSkew: 0 }
    }
    case 'block': {
      const [body, cap] = [leaves(form.spot, at, into), leaves(form.cap, at, into)]
      // A lower rail ends on the block's side, under its cap; one as high as the cap runs into the cap's edge.
      const under = view.y + view.climb * cap <= form.top - sizes.rail.height + 1e-6
      return { rail: under ? body : cap, skew: 0, fill: body, fillSkew: 0 }
    }
    case 'wall': {
      const across = joint.face ? dot(joint.face, rightOf(way)) : 1
      const cut = joint.face && Math.abs(across) > 0.2 ? dot(joint.face, way) / across : 0
      return { rail: 0, skew: cut, fill: sizes.pane ? WALL_GAP : 0, fillSkew: sizes.pane ? 0 : cut }
    }
    case 'open':
      return { rail: 0, skew: 0, fill: sizes.pane ? END_GAP : LIP, fillSkew: 0 }
  }
}

/** A box that much larger all round, for a post's foot and cap. */
export const wider = (spot: Spot, by: number): Spot => ({ ...spot, half: [spot.half[0] + by, spot.half[1] + by] })
