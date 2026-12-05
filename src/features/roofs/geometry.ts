// Pure roof geometry on the x/z plane: the outline's shape, its overhang, and a gable's frame.
import { WALL_HEIGHT } from '../../core/constants'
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

/**
 * The outline pushed outward by d, with miter joins. At a convex corner a miter
 * reaching beyond 2·d is bevelled into two points instead. A concave corner takes
 * its miter point, where the two offset sides cross. When a side is too short to
 * reach that far (a sharp corner between sampled curves), both offsets and the
 * corner itself are kept, a small fold that outerBoundary removes. Either winding.
 */
export function offsetPolygon(nodes: readonly Vec2[], d: number): Vec2[] {
  const count = nodes.length
  // Outward is the right-hand side of each edge for a counter-clockwise outline, the left for clockwise.
  const orientation = signedArea(nodes) > 0 ? 1 : -1
  const normals = nodes.map((a, i) => {
    const edge = unit(sub(nodes[(i + 1) % count], a))
    return { x: (orientation * edge.z) + 0, z: (-orientation * edge.x) + 0 }
  })

  const result: Vec2[] = []
  for (let i = 0; i < count; i++) {
    const corner = nodes[i]
    const before = normals[(i - 1 + count) % count]
    const after = normals[i]
    const facing = 1 + dot(before, after)
    if (facing < EPSILON) {
      result.push(add(corner, scale(before, d)), add(corner, scale(after, d)))
      continue
    }
    // The turn's sign against the winding: negative at a reflex (concave) corner.
    const incoming = sub(corner, nodes[(i - 1 + count) % count])
    const outgoing = sub(nodes[(i + 1) % count], corner)
    const concave = (incoming.x * outgoing.z - incoming.z * outgoing.x) * orientation < 0
    const miter = scale(add(before, after), d / facing)
    // how much of each side the miter uses up at a concave corner
    const setback = Math.abs(dot(miter, unit(outgoing)))
    if (concave && setback > Math.min(length(incoming), length(outgoing)) / 2) {
      result.push(add(corner, scale(before, d)), corner, add(corner, scale(after, d)))
    } else if (concave || length(miter) <= 2 * d) {
      result.push(add(corner, miter))
    } else {
      result.push(add(corner, scale(before, d)), add(corner, scale(after, d)))
    }
  }
  return result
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
  base = WALL_HEIGHT,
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
