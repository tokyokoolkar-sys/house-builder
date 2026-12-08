// Pulling one side of a closed outline out or in (SPEC v9 Q5): the side moves parallel to itself and its two
// neighbours stretch or shrink along their own lines to meet it. Pure; roofs, floors and voids all use it.
import { isSimpleOutline, sampleOutline } from '../features/roofs/outline'
import { LOT_HALF, MIN_SHAPE_NODES } from './constants'
import { signedArea } from './geometry'
import type { Vec2 } from './types'

/** no edge may end up shorter than this, in metres */
export const MIN_EDGE = 0.1
/** two edges whose directions differ by a sine this small are parallel: they have no meeting point */
const PARALLEL = 1e-6

export const PULL_STOPPED = "That side can't go any further"
export const OFF_LOT = 'Everything must stay on the lot'

/** Kept to the nanometre, so a pull gives 0.3 and not 0.30000000000000004, and never -0. */
export const tidy = (v: number) => Math.round(v * 1e9) / 1e9 + 0

const length = (a: Vec2, b: Vec2) => Math.hypot(b.x - a.x, b.z - a.z)

/** The unit vector from a to b; null when they are one point. */
function direction(a: Vec2, b: Vec2): Vec2 | null {
  const span = length(a, b)
  return span === 0 ? null : { x: (b.x - a.x) / span, z: (b.z - a.z) / span }
}

/** 1 or -1 by the sign of the outline's area, curves included: which way round it runs. */
export function winding(nodes: readonly Vec2[], bulges: readonly number[]): 1 | -1 {
  return signedArea(sampleOutline(nodes, bulges)) > 0 ? 1 : -1
}

/**
 * The unit vector out of the outline at edge `index`'s chord (an arc's middle shares it): away from the
 * inside, whichever way round the outline runs. Not a number for an edge of no length.
 */
export function outwardNormal(nodes: readonly Vec2[], bulges: readonly number[], index: number): Vec2 {
  const a = nodes[index]
  const b = nodes[(index + 1) % nodes.length]
  const chord = length(a, b)
  const sign = winding(nodes, bulges)
  return { x: (sign * (b.z - a.z)) / chord + 0, z: (-sign * (b.x - a.x)) / chord + 0 }
}

/**
 * Moves edge `index` (nodes[index] to the next node) of a closed outline parallel to itself, `distance`
 * metres out (negative: in). Each end of the edge goes to where the moved edge's line meets the line through
 * its other neighbour's chord; where that neighbour is parallel to it, the shared node moves straight out
 * with the edge. The moved edge keeps its bulge; each neighbour keeps its own, held to half its new chord;
 * every other edge is as it was. Null when an edge would get shorter than MIN_EDGE or a neighbour would run
 * out and turn round, the outline would cross itself or bend an edge past a half circle, the result is not a
 * number, or there are fewer than three nodes (two joined arcs have no neighbours to stretch). Distance 0
 * gives the outline as it is.
 */
export function pullEdge(
  nodes: readonly Vec2[],
  bulges: readonly number[],
  index: number,
  distance: number,
): { nodes: Vec2[]; bulges: number[] } | null {
  const count = nodes.length
  if (count < MIN_SHAPE_NODES || !Number.isInteger(index) || index < 0 || index >= count) return null
  const newBulges = nodes.map((_, i) => bulges[i] ?? 0)
  if (distance === 0) return { nodes: nodes.map(({ x, z }) => ({ x, z })), bulges: newBulges }

  const next = (index + 1) % count
  const before = (index + count - 1) % count
  const after = (next + 1) % count
  const along = direction(nodes[index], nodes[next])
  if (!along) return null
  const sign = winding(nodes, bulges)
  const normal = { x: sign * along.z, z: -sign * along.x }

  // Where the moved edge's line crosses the neighbour's line through `corner` and `far`. With v the neighbour's
  // unit direction and u the moved edge's, the crossing is corner + t·v where t = ±distance / sin(v, u).
  const slide = (corner: Vec2, far: Vec2): Vec2 | null => {
    const toward = direction(far, corner)
    if (!toward) return null
    const sine = toward.x * along.z - toward.z * along.x
    const point =
      Math.abs(sine) < PARALLEL
        ? { x: corner.x + normal.x * distance, z: corner.z + normal.z * distance }
        : { x: corner.x + (toward.x * sign * distance) / sine, z: corner.z + (toward.z * sign * distance) / sine }
    if (!Number.isFinite(point.x) || !Number.isFinite(point.z)) return null
    // A neighbour may shrink but not run out and turn round: that outline would be reached by jumping over a
    // collapsed one, and a fast drag must not be able to.
    return (point.x - far.x) * toward.x + (point.z - far.z) * toward.z > 0 ? point : null
  }
  const start = slide(nodes[index], nodes[before])
  const end = slide(nodes[next], nodes[after])
  if (!start || !end) return null

  const moved = nodes.map(({ x, z }) => ({ x, z }))
  moved[index] = { x: tidy(start.x), z: tidy(start.z) }
  moved[next] = { x: tidy(end.x), z: tidy(end.z) }

  // The three edges that changed: the neighbour before, the moved edge, the neighbour after.
  const chords = [before, index, next].map((i) => length(moved[i], moved[(i + 1) % count]))
  if (!chords.every((chord) => chord >= MIN_EDGE - 1e-9)) return null

  const held = (bulge: number, chord: number) => (Math.abs(bulge) <= chord / 2 ? bulge : tidy((Math.sign(bulge) * chord) / 2))
  newBulges[before] = held(newBulges[before], chords[0])
  newBulges[next] = held(newBulges[next], chords[2])
  return isSimpleOutline(moved, newBulges) ? { nodes: moved, bulges: newBulges } : null
}

/** Whether the point is on the lot; its edge is on it. */
export const onLot = (p: Vec2): boolean => Math.abs(p.x) <= LOT_HALF + 1e-6 && Math.abs(p.z) <= LOT_HALF + 1e-6

/**
 * `pullEdge` for a drag: the pulled outline, or the reason the pull stops. Only the pulled edge's two ends
 * move, so only they are held to the lot.
 */
export function pullOutline(
  nodes: readonly Vec2[],
  bulges: readonly number[],
  index: number,
  distance: number,
): { nodes: Vec2[]; bulges: number[] } | string {
  const pulled = pullEdge(nodes, bulges, index, distance)
  if (!pulled) return PULL_STOPPED
  return [index, (index + 1) % nodes.length].every((i) => onLot(pulled.nodes[i])) ? pulled : OFF_LOT
}
