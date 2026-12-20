// v46 (SPEC v46 rules 4-6): curves through Smooth points. A Smooth point's curve heads from the point before towards
// the point after; an edge with one Smooth end is the one arc through both ends with that heading; an edge with two is a
// biarc, two arcs meeting at a joint. The resolved outline is the stored points plus those joints, every edge one arc,
// so every reader that takes points and bulges draws it unchanged. Pure, and imported by the store.
import type { Vec2 } from '../../core/types'

/** The stored points and edges resolved: every edge one arc (bulge as Wall.bulge), joints added where an edge is two. */
export interface Resolved {
  nodes: Vec2[]
  bulges: number[]
  /** per drawn edge, the stored edge it is (or is part of) */
  edge: number[]
  /** per drawn point, the stored point it is, or -1 for a joint */
  point: number[]
}

/** a vector shorter than this has no direction */
const TINY = 1e-9

/** True when any point is Smooth. */
export const hasSmooth = (smooth: readonly boolean[] | undefined): boolean => smooth?.some(Boolean) ?? false

const sub = (p: Vec2, q: Vec2): Vec2 => ({ x: p.x - q.x, z: p.z - q.z })
const dot = (p: Vec2, q: Vec2) => p.x * q.x + p.z * q.z
const length = (v: Vec2) => Math.hypot(v.x, v.z)

/** The unit vector of v, or null when it has no direction. */
function unit(v: Vec2): Vec2 | null {
  const l = length(v)
  return l > TINY ? { x: v.x / l, z: v.z / l } : null
}

/**
 * The heading at point i: from the point before towards the point after (rule 4). Null where they coincide (a shape of
 * two points), where the point is drawn as a Sharp one.
 */
export function heading(nodes: readonly Vec2[], i: number): Vec2 | null {
  const n = nodes.length
  return unit(sub(nodes[(i + 1) % n], nodes[(i - 1 + n) % n]))
}

/** The angle from the chord a→b to t, signed so that toward the chord's left (as Wall.bulge's) is positive. */
function angleFromChord(a: Vec2, b: Vec2, t: Vec2): number | null {
  const u = unit(sub(b, a))
  if (!u) return null
  const left = { x: u.z, z: -u.x }
  return Math.atan2(dot(t, left), dot(t, u))
}

/** The bulge of the arc a→b whose half sweep is `half` radians, held to a half circle. */
function bulgeOfHalfSweep(a: Vec2, b: Vec2, half: number): number {
  const held = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, half))
  return (length(sub(b, a)) / 2) * Math.tan(held / 2) + 0
}

/** The bulge of the arc from a to b that leaves a heading t (a unit vector), at most a half circle. */
export function bulgeLeaving(a: Vec2, b: Vec2, t: Vec2): number {
  const angle = angleFromChord(a, b, t)
  return angle === null ? 0 : bulgeOfHalfSweep(a, b, angle)
}

/** The bulge of the arc from a to b that arrives at b heading t (a unit vector), at most a half circle. */
export function bulgeArriving(a: Vec2, b: Vec2, t: Vec2): number {
  const angle = angleFromChord(a, b, t)
  return angle === null ? 0 : bulgeOfHalfSweep(a, b, -angle)
}

/**
 * The joint of the biarc from a (heading ta) to b (heading tb) with equal tangent lengths: the middle of a + d·ta and
 * b − d·tb, where those two are 2d apart. Null when no such d > 0 exists.
 */
export function biarcJoint(a: Vec2, ta: Vec2, b: Vec2, tb: Vec2): Vec2 | null {
  const v = sub(b, a)
  const t = { x: ta.x + tb.x, z: ta.z + tb.z }
  const vt = dot(v, t)
  const vv = dot(v, v)
  // |v − d·t|² = 4d²  ⇔  (t·t − 4)·d² − 2(v·t)·d + v·v = 0, and t·t − 4 = 2(ta·tb − 1) ≤ 0.
  const quad = 2 * (dot(ta, tb) - 1)
  let d: number
  if (Math.abs(quad) <= TINY) {
    if (vt <= TINY) return null
    d = vv / (2 * vt)
  } else {
    const root = Math.sqrt(vt * vt - quad * vv)
    // quad < 0 and vv > 0, so the roots have opposite signs: the positive one.
    d = Math.max((vt + root) / quad, (vt - root) / quad)
  }
  if (!(d > TINY) || !Number.isFinite(d)) return null
  return { x: (a.x + d * ta.x + b.x - d * tb.x) / 2, z: (a.z + d * ta.z + b.z - d * tb.z) / 2 }
}

/** The identity resolution: the same arrays, each edge and point its own. */
const identity = (nodes: Vec2[], bulges: number[]): Resolved => ({
  nodes,
  bulges,
  edge: nodes.map((_, i) => i),
  point: nodes.map((_, i) => i),
})

/**
 * The resolved outline (rule 6). With no Smooth point the same `nodes` and `bulges` arrays come back untouched. A
 * Smooth point whose neighbours coincide (heading null) is drawn as a Sharp one.
 */
export function resolveSmooth(nodes: Vec2[], bulges: number[], smooth: readonly boolean[] | undefined): Resolved {
  if (!hasSmooth(smooth)) return identity(nodes, bulges)
  const n = nodes.length
  const headings = nodes.map((_, i) => (smooth?.[i] ? heading(nodes, i) : null))
  const out: Resolved = { nodes: [], bulges: [], edge: [], point: [] }
  for (let i = 0; i < n; i++) {
    const a = nodes[i]
    const b = nodes[(i + 1) % n]
    const ta = headings[i]
    const tb = headings[(i + 1) % n]
    out.nodes.push(a)
    out.point.push(i)
    const joint = ta && tb ? biarcJoint(a, ta, b, tb) : null
    if (ta && tb && joint) {
      out.bulges.push(bulgeLeaving(a, joint, ta), bulgeArriving(joint, b, tb))
      out.edge.push(i, i)
      out.nodes.push(joint)
      out.point.push(-1)
    } else {
      out.bulges.push(ta ? bulgeLeaving(a, b, ta) : tb ? bulgeArriving(a, b, tb) : (bulges[i] ?? 0))
      out.edge.push(i)
    }
  }
  return out
}

/** Per drawn edge, the value its stored edge has (a joint's two arcs share their edge's). */
export const spreadPerEdge = <T>(values: readonly T[], resolved: Resolved): T[] => resolved.edge.map((i) => values[i])

/** Per drawn point, the value its stored point has; a joint takes `joint`. */
export const spreadPerPoint = <T, J>(values: readonly T[], resolved: Resolved, joint: J): (T | J)[] =>
  resolved.point.map((i) => (i < 0 ? joint : values[i]))

/**
 * v46 (SPEC v46 rules 6, 7): a flat roof as drawn, its curves through Smooth points as points and bulges of their own,
 * its overhangs spread over them, and no Smooth point left; the roof itself when it is pitched (drawn Sharp) or has no
 * Smooth point. Read by everything that draws or walks a flat roof, before it works out supports or corners, so every
 * array it builds is indexed alike. Never for editing: its points are not the stored ones.
 */
export function drawnRoof<T extends { nodes: Vec2[]; bulges: number[]; overhangs: number[]; smooth?: boolean[]; style: string }>(roof: T): T {
  if (roof.style !== 'flat' || !hasSmooth(roof.smooth)) return roof
  const resolved = resolveSmooth(roof.nodes, roof.bulges, roof.smooth)
  const next: T = { ...roof, nodes: resolved.nodes, bulges: resolved.bulges, overhangs: spreadPerEdge(roof.overhangs, resolved) }
  delete next.smooth
  return next
}

/** The Smooth list as stored: absent once no point is Smooth (as a save writes it). */
export const storedSmooth = (smooth: readonly boolean[]): boolean[] | undefined => (smooth.some(Boolean) ? [...smooth] : undefined)

/** v46 (SPEC v46 rule 3): the Smooth list with point `index` gone, as stored. */
export const smoothWithout = (smooth: readonly boolean[] | undefined, index: number): boolean[] | undefined =>
  smooth ? storedSmooth(smooth.filter((_, i) => i !== index)) : undefined

/** v46 (SPEC v46 rule 3): the Smooth list of `count` points with a point put in at `index`, Smooth or not, as stored. */
export function smoothWith(smooth: readonly boolean[] | undefined, count: number, index: number, value: boolean): boolean[] | undefined {
  const flags = Array.from({ length: count }, (_, i) => smooth?.[i] ?? false)
  flags.splice(index, 0, value)
  return storedSmooth(flags)
}
