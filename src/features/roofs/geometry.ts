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
 * reaching beyond 2·d is bevelled into two points instead. A concave corner
 * always takes its plain miter point (where the offset edges cross), since a
 * bevel there would fold the outline over itself. Works for either winding.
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
    if (concave || length(miter) <= 2 * d) {
      result.push(add(corner, miter))
    } else {
      result.push(add(corner, scale(before, d)), add(corner, scale(after, d)))
    }
  }
  return result
}

/** Where two segments meet (a crossing or a touch), or null. Parallel ones never count. */
function meeting(a: Vec2, b: Vec2, c: Vec2, d: Vec2): Vec2 | null {
  const r = sub(b, a)
  const s = sub(d, c)
  const denominator = r.x * s.z - r.z * s.x
  if (Math.abs(denominator) < EPSILON) return null
  const from = sub(c, a)
  const t = (from.x * s.z - from.z * s.x) / denominator
  const u = (from.x * r.z - from.z * r.x) / denominator
  const within = (v: number) => v >= -EPSILON && v <= 1 + EPSILON
  return within(t) && within(u) ? add(a, scale(r, t)) : null
}

const withoutRepeats = (ring: readonly Vec2[]) =>
  ring.filter((p, i) => length(sub(p, ring[(i + ring.length - 1) % ring.length])) > EPSILON)

/** The first place two sides that are not neighbours meet, split into the two rings joined there. */
function splitAtMeeting(ring: readonly Vec2[]): [Vec2[], Vec2[]] | null {
  const count = ring.length
  for (let i = 0; i < count; i++) {
    for (let j = i + 2; j < count; j++) {
      if ((j + 1) % count === i) continue
      const at = meeting(ring[i], ring[i + 1], ring[j], ring[(j + 1) % count])
      // Both parts have fewer corners than the ring, so splitting always comes to an end.
      if (at) return [[at, ...ring.slice(i + 1, j + 1)], [...ring.slice(0, i + 1), at, ...ring.slice(j + 1)]]
    }
  }
  return null
}

/**
 * The ring without the loops it ties in itself: wherever it meets itself, the part
 * that covers more ground the right way round (`winding`, the sign of its signed area) stays.
 */
export function removeLoops(ring: readonly Vec2[], winding: number): Vec2[] {
  let kept = [...ring]
  for (let split = splitAtMeeting(kept); split; split = splitAtMeeting(kept)) {
    const [first, second] = split.map(withoutRepeats)
    kept = signedArea(first) * winding > signedArea(second) * winding ? first : second
  }
  return kept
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
