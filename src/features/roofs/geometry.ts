// Pure roof geometry on the x/z plane: the outline's shape, its overhang, and a gable's frame.
import { signedArea } from '../../core/geometry'
import type { Vec2 } from '../../core/types'

const RIGHT_ANGLE = Math.PI / 2
/** a corner may be this far off square, in radians */
const RIGHT_ANGLE_TOLERANCE = (1 * Math.PI) / 180
const EPSILON = 1e-9

const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, z: a.z + b.z })
const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, z: a.z - b.z })
const scale = (a: Vec2, k: number): Vec2 => ({ x: a.x * k, z: a.z * k })
const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.z * b.z
const length = (a: Vec2): number => Math.hypot(a.x, a.z)
const unit = (a: Vec2): Vec2 => scale(a, 1 / length(a))

/** Exactly four corners, each 90° within 1°. Any orientation. */
export function isRectangle(nodes: readonly Vec2[]): boolean {
  if (nodes.length !== 4) return false
  return nodes.every((corner, i) => {
    const before = sub(nodes[(i + 3) % 4], corner)
    const after = sub(nodes[(i + 1) % 4], corner)
    const lengths = length(before) * length(after)
    if (lengths < EPSILON) return false
    const angle = Math.acos(Math.max(-1, Math.min(1, dot(before, after) / lengths)))
    return Math.abs(angle - RIGHT_ANGLE) <= RIGHT_ANGLE_TOLERANCE
  })
}

/** two pushes closer than this are one */
const SAME_PUSH = 1e-6
/** above this (a cosine, 45°), edges pushed by different amounts meet in a square step, not where their lines cross */
const STEP_BELOW = Math.SQRT1_2
/** below this, 1 + the cosine: the corner all but doubles back, and its lines would cross far away */
const BACK_FLOOR = 0.1

/**
 * The corner of two edges pushed out by different distances. Their normals are before and after,
 * the pushes d1 and d2. Where the pushed edges cross is the corner; a corner shallower than 45°
 * (or one that doubles back) gets two points, a square step, because the crossing is far away.
 * The same rule as the floors' slab outline.
 */
function unevenCorner(corner: Vec2, before: Vec2, after: Vec2, d1: number, d2: number, incoming: Vec2, outgoing: Vec2): Vec2[] {
  const step = [add(corner, scale(before, d1)), add(corner, scale(after, d2))]
  const c = dot(before, after)
  if (c > STEP_BELOW || 1 + c < BACK_FLOOR) return step
  // The point that lies d1 out along `before` and d2 out along `after`.
  const k1 = (d1 - c * d2) / (1 - c * c)
  const k2 = (d2 - c * d1) / (1 - c * c)
  const crossing = add(scale(before, k1), scale(after, k2))
  // How much of each side the crossing uses up. Past half a side (a short chord of a sampled
  // curve), the offsets fold over each other: keep both and the corner, for outerBoundary to undo.
  const usedIn = -dot(crossing, unit(incoming))
  const usedOut = dot(crossing, unit(outgoing))
  if (usedIn > length(incoming) / 2 || usedOut > length(outgoing) / 2) return [step[0], corner, step[1]]
  // A sharp convex corner sends the crossing far out: bevel it, as an even push does past 2·d.
  if (usedIn < 0 && usedOut < 0 && length(crossing) > 2 * Math.max(d1, d2)) return step
  return [add(corner, crossing)]
}

/**
 * R3 corners: what a flat roof's corner must cover. `points` are the corners of the wall pieces drawn at the node (both
 * of its edges stand on walls), `clearance` how far inside the roof's edge they must all lie: the smaller overhang of
 * the two edges (plus the hung roof's proud). `cut`, when given, is a decision made elsewhere: the corner is cut at
 * that reach along its bisector whatever its own bevel (the slab's cut, moved in, for the parapet's edge, which must
 * agree with the slab it stands on).
 */
export interface CornerCover {
  points: readonly Vec2[]
  clearance: number
  cut?: number
}

/** how far short of the clearance a wall point may lie and still count as clear, in metres */
const CLEAR_SLACK = 1e-9

/**
 * R3 corners: the reach along the bisector a convex corner sharper than a right angle is cut at, or null to keep its
 * plain result. A plain bevel (two points, on the before edge's line first) stays only if every wall-corner point lies
 * the clearance inside its chord already; otherwise the cut is the clearance past the furthest wall point along the
 * bisector. A miter or a fold stays as it is: the miter is as far as the pushed edges reach.
 */
function cornerReach(corner: Vec2, bisector: Vec2, plain: Vec2[], cover: CornerCover): number | null {
  if (cover.cut !== undefined) return cover.cut
  if (plain.length !== 2 || cover.points.length === 0) return null
  const chord = sub(plain[1], plain[0])
  if (length(chord) < EPSILON) return null
  const across = unit({ x: chord.z, z: -chord.x })
  const out = dot(across, bisector) < 0 ? scale(across, -1) : across
  if (cover.points.every((p) => dot(sub(plain[0], p), out) >= cover.clearance - CLEAR_SLACK)) return null
  return Math.max(...cover.points.map((p) => dot(sub(p, corner), bisector))) + cover.clearance
}

/**
 * R3 corners: the corner cut by the line square to its bisector `reach` from the node, between the two pushed edge
 * lines; or, when that line lies past where the pushed lines cross, the crossing. Null when an edge runs too near
 * square to the line to be cut by it.
 */
function cutCorner(corner: Vec2, before: Vec2, after: Vec2, d1: number, d2: number, incoming: Vec2, outgoing: Vec2, bisector: Vec2, reach: number): Vec2[] | null {
  const c = dot(before, after)
  // Where the pushed edge lines cross: no nearer cut is needed past it.
  const crossing = add(scale(before, (d1 - c * d2) / (1 - c * c)), scale(after, (d2 - c * d1) / (1 - c * c)))
  if (dot(crossing, bisector) <= reach) return [add(corner, crossing)]
  const towardsIn = dot(unit(incoming), bisector)
  const towardsOut = -dot(unit(outgoing), bisector)
  if (towardsIn < EPSILON || towardsOut < EPSILON) return null
  const onBefore = add(add(corner, scale(before, d1)), scale(unit(incoming), (reach - d1 * dot(before, bisector)) / towardsIn))
  const onAfter = sub(add(corner, scale(after, d2)), scale(unit(outgoing), (reach - d2 * dot(after, bisector)) / towardsOut))
  return [onBefore, onAfter]
}

/**
 * One corner of offsetPolygon: its plain result (plainCorner), or with a cover at a convex corner sharper than a right
 * angle, the cut cornerReach decides (`cut`: the reach, or null when the corner is plain).
 */
function corner(nodes: readonly Vec2[], normals: readonly Vec2[], push: (i: number) => number, orientation: number, i: number, cover?: CornerCover | null): { points: Vec2[]; cut: number | null } {
  const count = nodes.length
  const node = nodes[i]
  const before = normals[(i - 1 + count) % count]
  const after = normals[i]
  const [d1, d2] = [push((i - 1 + count) % count), push(i)]
  const incoming = sub(node, nodes[(i - 1 + count) % count])
  const outgoing = sub(nodes[(i + 1) % count], node)
  const plain = plainCorner(node, before, after, d1, d2, incoming, outgoing, orientation)
  if (!cover) return { points: plain, cut: null }
  const c = dot(before, after)
  const convex = (incoming.x * outgoing.z - incoming.z * outgoing.x) * orientation > 0
  if (!convex || c >= 0 || 1 + c < EPSILON) return { points: plain, cut: null }
  const bisector = unit(add(before, after))
  const reach = cornerReach(node, bisector, plain, cover)
  const cut = reach === null ? null : cutCorner(node, before, after, d1, d2, incoming, outgoing, bisector, reach)
  return cut ? { points: cut, cut: reach } : { points: plain, cut: null }
}

/** The outline's winding, each edge's outward normal and its push, as offsetPolygon reads them. */
function pushedEdges(nodes: readonly Vec2[], distances: number | readonly number[]) {
  const count = nodes.length
  // Outward is the right-hand side of each edge for a counter-clockwise outline, the left for clockwise.
  const orientation = signedArea(nodes) > 0 ? 1 : -1
  const push = (i: number) => (typeof distances === 'number' ? distances : distances[i])
  const normals = nodes.map((a, i) => {
    const edge = unit(sub(nodes[(i + 1) % count], a))
    return { x: (orientation * edge.z) + 0, z: (-orientation * edge.x) + 0 }
  })
  return { orientation, push, normals }
}

/**
 * The outline pushed outward by d (one distance, or one per edge: edge i runs from nodes[i] to the
 * next), with miter joins. At a convex corner a miter
 * reaching beyond 2·d is bevelled into two points instead. A concave corner takes
 * its miter point, where the two offset sides cross. When a side is too short to
 * reach that far (a sharp corner between sampled curves), both offsets and the
 * corner itself are kept, a small fold that outerBoundary removes. Either winding.
 * R3 corners: `covers`, per node, what a flat roof's sharp walled corner must cover (cornerReach); left out, or a
 * node without one, the corner is as it always was. Only flat roofs pass it: floor slabs never do.
 */
export function offsetPolygon(nodes: readonly Vec2[], distances: number | readonly number[], covers?: readonly (CornerCover | null | undefined)[]): Vec2[] {
  const { orientation, push, normals } = pushedEdges(nodes, distances)
  return nodes.flatMap((_, i) => corner(nodes, normals, push, orientation, i, covers?.[i]).points)
}

/**
 * R3 corners: per node, the reach along its bisector offsetPolygon cuts that corner at, or null where the corner is
 * as it always was: the decision itself, so the parapet's edge can take the slab's.
 */
export function offsetCuts(nodes: readonly Vec2[], distances: number | readonly number[], covers: readonly (CornerCover | null | undefined)[]): (number | null)[] {
  const { orientation, push, normals } = pushedEdges(nodes, distances)
  return nodes.map((_, i) => corner(nodes, normals, push, orientation, i, covers[i]).cut)
}

/** One corner of offsetPolygon as it always was: its miter point, a bevel's two points, or a fold's three. */
function plainCorner(corner: Vec2, before: Vec2, after: Vec2, d1: number, d2: number, incoming: Vec2, outgoing: Vec2, orientation: number): Vec2[] {
  if (Math.abs(d1 - d2) >= SAME_PUSH) return unevenCorner(corner, before, after, d1, d2, incoming, outgoing)
  const d = d1
  const facing = 1 + dot(before, after)
  if (facing < EPSILON) return [add(corner, scale(before, d)), add(corner, scale(after, d))]
  // The turn's sign against the winding: negative at a reflex (concave) corner.
  const concave = (incoming.x * outgoing.z - incoming.z * outgoing.x) * orientation < 0
  const miter = scale(add(before, after), d / facing)
  // how much of each side the miter uses up at a concave corner
  const setback = Math.abs(dot(miter, unit(outgoing)))
  if (concave && setback > Math.min(length(incoming), length(outgoing)) / 2) {
    return [add(corner, scale(before, d)), corner, add(corner, scale(after, d))]
  }
  if (concave || length(miter) <= 2 * d) return [add(corner, miter)]
  return [add(corner, scale(before, d)), add(corner, scale(after, d))]
}

/** closer than this, in metres, is touching */
const NEAR = 1e-7
const TURN = 2 * Math.PI

const cross = (a: Vec2, b: Vec2): number => a.x * b.z - a.z * b.x

type Side = [Vec2, Vec2]

function touches([a, b]: Side, p: Vec2): boolean {
  const side = sub(b, a)
  const t = Math.max(0, Math.min(1, dot(sub(p, a), side) / dot(side, side)))
  return length(sub(p, add(a, scale(side, t)))) <= NEAR
}

/** How far along `direction` (unit) from `from` the next corner or crossing is, `reach` at most. */
function firstStop(from: Vec2, direction: Vec2, reach: number, sides: readonly Side[]): number {
  let stop = reach
  const offer = (t: number) => {
    if (t > NEAR && t < stop) stop = t
  }
  for (const [a, b] of sides) {
    for (const corner of [a, b]) {
      const to = sub(corner, from)
      if (Math.abs(cross(to, direction)) <= NEAR) offer(dot(to, direction))
    }
    const side = sub(b, a)
    const denominator = cross(direction, side)
    if (Math.abs(denominator) < EPSILON) continue
    const along = cross(sub(a, from), direction) / denominator
    if (along >= 0 && along <= 1) offer(cross(sub(a, from), side) / denominator)
  }
  return stop
}

/**
 * The outside edge of a ring that folds over itself: walked from its leftmost
 * point, taking at every meeting the way furthest out. Loops inside are left
 * behind, and so are holes the ring closes in.
 */
export function outerBoundary(ring: readonly Vec2[]): Vec2[] {
  const sides = ring
    .map((a, i): Side => [a, ring[(i + 1) % ring.length]])
    .filter(([a, b]) => length(sub(b, a)) > NEAR)
  const start = ring.reduce((low, p) => (p.x < low.x || (p.x === low.x && p.z < low.z) ? p : low))
  const boundary: Vec2[] = []
  let at = start
  // the angle back to where the walk came from; at the start, as if from the west
  let back = Math.PI
  // Every side is walked once at most in each direction, in a few pieces.
  for (let step = 0; step < sides.length * 4; step++) {
    let next: { turn: number; direction: Vec2; reach: number } | null = null
    for (const side of sides) {
      if (!touches(side, at)) continue
      for (const end of side) {
        const reach = length(sub(end, at))
        if (reach <= NEAR) continue
        const direction = unit(sub(end, at))
        let turn = (((Math.atan2(direction.z, direction.x) - back) % TURN) + TURN) % TURN
        // Straight back is the last resort.
        if (turn < EPSILON || turn > TURN - EPSILON) turn = TURN
        if (!next || turn < next.turn) next = { turn, direction, reach }
      }
    }
    if (!next) break
    boundary.push(at)
    at = add(at, scale(next.direction, firstStop(at, next.direction, next.reach, sides)))
    if (length(sub(at, start)) <= NEAR) return boundary
    back = Math.atan2(-next.direction.z, -next.direction.x)
  }
  // The walk did not come home: better the folded ring than a broken one.
  return [...ring]
}

export interface GableFrame {
  /** the middle of the rectangle, on the ground plane */
  centre: Vec2
  /** unit vector along the ridge */
  axis: Vec2
  /** unit vector across the ridge, perpendicular to axis */
  across: Vec2
  /** half the rectangle's extent along the ridge */
  halfAlong: number
  /** half the rectangle's extent across the ridge: the horizontal run of each slope */
  halfAcross: number
  /** the ridge's ends on the x/z plane; both at ridgeHeight */
  ridge: [Vec2, Vec2]
  ridgeHeight: number
  /** the two long eaves, both on the roof's base */
  eaves: [Vec2, Vec2][]
}

/**
 * The gable of a rectangle: the ridge runs along the first edge (or the second)
 * through the middle, and the roof rises at `pitchDeg` from its base to it.
 */
export function gableFrame(
  nodes: readonly Vec2[],
  pitchDeg: number,
  ridgeAlongFirstEdge: boolean,
  base: number,
): GableFrame {
  const centre = scale(
    nodes.reduce((sum, p) => add(sum, p), { x: 0, z: 0 }),
    1 / nodes.length,
  )
  const edge = ridgeAlongFirstEdge ? sub(nodes[1], nodes[0]) : sub(nodes[2], nodes[1])
  const axis = unit(edge)
  const across = { x: -axis.z, z: axis.x }

  const halfAlong = Math.max(...nodes.map((p) => Math.abs(dot(sub(p, centre), axis))))
  const halfAcross = Math.max(...nodes.map((p) => Math.abs(dot(sub(p, centre), across))))
  const along = scale(axis, halfAlong)
  const side = (s: number) => scale(across, s * halfAcross)

  const ridgeHeight = base + halfAcross * Math.tan((pitchDeg * Math.PI) / 180)
  return {
    centre,
    axis,
    across,
    halfAlong,
    halfAcross,
    ridge: [sub(centre, along), add(centre, along)],
    ridgeHeight,
    eaves: [-1, 1].map((s) => [
      add(add(centre, side(s)), scale(axis, -halfAlong)),
      add(add(centre, side(s)), along),
    ]) as [Vec2, Vec2][],
  }
}

/**
 * The overhang each side of a gable takes, found from where its edges lie in the frame, not from
 * their order: an edge whose middle is out across the ridge is an eave on that side, one out along
 * it is an end (a rake). Eaves are [slope A's side (-across), slope B's side (+across)]; ends are
 * [the -axis end, the +axis end]. A side no edge claims (a gable dragged off its rectangle) takes
 * the largest overhang, so the roof still covers.
 */
export function gableOverhangs(
  nodes: readonly Vec2[],
  frame: Pick<GableFrame, 'centre' | 'axis' | 'across'>,
  overhangs: readonly number[],
): { eaves: [number, number]; ends: [number, number] } {
  const widest = Math.max(0, ...overhangs)
  const eaves: [number, number] = [widest, widest]
  const ends: [number, number] = [widest, widest]
  nodes.forEach((node, i) => {
    const slot = gableEdgeSlot(frame, node, nodes[(i + 1) % nodes.length])
    ;(slot.kind === 'eave' ? eaves : ends)[slot.side] = overhangs[i] ?? widest
  })
  return { eaves, ends }
}

/**
 * Which part of a gable the edge a→b is: an eave on one side of the ridge, or an end at one end of
 * it. `side` is 0 for the -across eave (slope A) and the -axis end, 1 for the other.
 */
export function gableEdgeSlot(
  frame: Pick<GableFrame, 'centre' | 'axis' | 'across'>,
  a: Vec2,
  b: Vec2,
): { kind: 'eave' | 'end'; side: 0 | 1 } {
  const middle = sub(scale(add(a, b), 0.5), frame.centre)
  const out = dot(middle, frame.across)
  const along = dot(middle, frame.axis)
  const eave = Math.abs(out) >= Math.abs(along)
  return { kind: eave ? 'eave' : 'end', side: (eave ? out : along) < 0 ? 0 : 1 }
}
