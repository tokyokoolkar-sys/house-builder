// v19 (SPEC rule 6): a drawn floor's outline with its curved edges. Edge i runs from nodes[i] to nodes[(i + 1) % n]
// and bends by bulges[i], as a wall and a roof edge do. Every reader of a floor's outline goes through floorOutline,
// so a floor with no bulges reads exactly the nodes it always did. v46 (SPEC v46 rule 6): the curves through its Smooth
// points are worked out here too (resolveSmooth), so every reader draws them. Pure: the store and core/standing import it.
import { distance, isSimplePolygon } from '../../core/geometry'
import { onLot, type HasLot } from '../../core/lot'
import type { FloorShape, Vec2 } from '../../core/types'
import { edgeOf, isSimpleOutline, sampleOutline } from '../roofs/outline'
import { hasSmooth, resolveSmooth, type Resolved } from '../roofs/smoothPoints'
import { curveBounds, type Bounds } from '../walls/arc'

type Outlined = Pick<FloorShape, 'nodes' | 'bulges' | 'smooth'>

/** halvings of a bend that runs off the lot: well under a millimetre on any lot */
const LIMIT_STEPS = 40
/** a bulge this small is a straight edge */
const STRAIGHT = 1e-9

/** True when any edge of the floor is bent; v46, or any point is Smooth (SPEC v46 rule 8). */
export const isCurvedFloor = (floor: Pick<FloorShape, 'bulges' | 'smooth'>): boolean => (floor.bulges?.some((b) => b !== 0) ?? false) || hasSmooth(floor.smooth)

/** One bulge per edge, 0 where none is stored. */
export const floorBulges = (floor: Pick<FloorShape, 'nodes' | 'bulges'>): number[] => floor.nodes.map((_, i) => floor.bulges?.[i] ?? 0)

/** v46: the floor's points and edges with the curves through its Smooth points worked out (resolveSmooth). */
export const resolvedFloor = (floor: Outlined): Resolved => resolveSmooth(floor.nodes, floorBulges(floor), floor.smooth)

/**
 * v46: the floor as drawn, its curves through Smooth points as points and bulges of their own and no Smooth point left,
 * for readers that walk its edges; the floor itself when no point is Smooth. Never for editing: its points are not the
 * stored ones.
 */
export function drawnFloor<T extends Outlined>(floor: T): T {
  if (!hasSmooth(floor.smooth)) return floor
  const { nodes, bulges } = resolvedFloor(floor)
  const next = withFloorBulges({ ...floor, nodes }, bulges)
  delete next.smooth
  return next
}

/**
 * The outline as drawn: the nodes themselves (the same array) when every edge is straight, else a ring of points
 * with each arc sampled as a wall's is.
 */
export function floorOutline(floor: Outlined): Vec2[] {
  if (!isCurvedFloor(floor)) return floor.nodes
  const { nodes, bulges } = resolvedFloor(floor)
  return sampleOutline(nodes, bulges)
}

/** Whether the outline is a usable one: straight floors as before (no crossing, some area), curved ones as a roof is judged. */
export function isFloorOutline(floor: Outlined): boolean {
  if (!isCurvedFloor(floor)) return isSimplePolygon(floor.nodes)
  const { nodes, bulges } = resolvedFloor(floor)
  return isSimpleOutline(nodes, bulges)
}

/** The bulges as stored: absent once every edge is straight (as a save writes them). */
export function storedBulges(bulges: readonly number[]): number[] | undefined {
  return bulges.some((b) => Math.abs(b) > STRAIGHT) ? bulges.map((b) => (Math.abs(b) > STRAIGHT ? b : 0)) : undefined
}

/** The floor with these bulges; the field goes when all are 0, so a straightened floor saves as an old one did. */
export function withFloorBulges<T extends Outlined>(floor: T, bulges: readonly number[]): T {
  const next = { ...floor }
  const stored = storedBulges(bulges)
  if (stored) next.bulges = stored
  else delete next.bulges
  return next
}

/** The box round each edge's curve (its arc's extreme included); v46, round all its drawn arcs. */
export function floorEdgeBounds(floor: Outlined): Bounds[] {
  if (!hasSmooth(floor.smooth)) return floor.nodes.map((_, i) => curveBounds(edgeOf(floor.nodes, floorBulges(floor), i)))
  const r = resolvedFloor(floor)
  return floor.nodes.map((_, i) => {
    const boxes = r.edge.flatMap((e, k) => (e === i ? [curveBounds(edgeOf(r.nodes, r.bulges, k))] : []))
    return {
      minX: Math.min(...boxes.map((b) => b.minX)),
      minZ: Math.min(...boxes.map((b) => b.minZ)),
      maxX: Math.max(...boxes.map((b) => b.maxX)),
      maxZ: Math.max(...boxes.map((b) => b.maxZ)),
    }
  })
}

const boundsOnLot = (lot: HasLot, box: Bounds) =>
  onLot(lot, { x: box.minX, z: box.minZ }) && onLot(lot, { x: box.maxX, z: box.maxZ })

/** True when every edge's curve, not just its ends, lies on the lot. */
export const curvesOnLot = (lot: HasLot, floor: Outlined): boolean => floorEdgeBounds(floor).every((box) => boundsOnLot(lot, box))

/**
 * The bend edge a→b may take so its curve stays on the lot: `bulge` itself when it does, else the largest bend of the
 * same sign that does (0 when even the chord is off it, which the point clamps never allow).
 */
export function lotBulge(lot: HasLot, a: Vec2, b: Vec2, bulge: number): number {
  const fits = (value: number) => boundsOnLot(lot, curveBounds({ a, b, bulge: value }))
  if (bulge === 0 || fits(bulge)) return bulge
  let inside = 0
  let outside = Math.abs(bulge)
  for (let step = 0; step < LIMIT_STEPS; step++) {
    const middle = (inside + outside) / 2
    if (fits(Math.sign(bulge) * middle)) inside = middle
    else outside = middle
  }
  return Math.sign(bulge) * inside + 0
}

export const FLOOR_CROSSES = "A floor can't cross itself"

/**
 * Edge `index` bent to `bulge` (a sagitta in metres, signed as Wall.bulge), held so its curve stays on the lot. A bend
 * that makes the outline cross itself, or bends past a half circle, is refused with the reason.
 */
export function bendFloorEdge<T extends Outlined>(floor: T, index: number, bulge: number, lot: HasLot): T | string {
  const { a, b } = edgeOf(floor.nodes, floorBulges(floor), index)
  const bulges = floorBulges(floor)
  bulges[index] = lotBulge(lot, a, b, bulge)
  const next = withFloorBulges(floor, bulges)
  return isFloorOutline(next) ? next : FLOOR_CROSSES
}

/**
 * The floor with one node moved, as a roof's (roofs/handles `moveNode`): its two edges keep their bulges up to the half
 * circle of the new chord; v19, a floor's also held so their curves stay on the lot.
 */
export function moveFloorNode<T extends Outlined>(floor: T, index: number, to: Vec2, lot: HasLot): T {
  const nodes = floor.nodes.map((p, i) => (i === index ? { x: to.x, z: to.z } : p))
  if (!isCurvedFloor(floor)) return { ...floor, nodes }
  const before = (index + nodes.length - 1) % nodes.length
  const bulges = floorBulges(floor).map((bulge, i) => {
    if (i !== index && i !== before) return bulge
    const a = nodes[i]
    const b = nodes[(i + 1) % nodes.length]
    const half = distance(a, b) / 2
    return lotBulge(lot, a, b, Math.abs(bulge) <= half ? bulge : Math.sign(bulge) * half)
  })
  return withFloorBulges({ ...floor, nodes }, bulges)
}

/**
 * v39 (SPEC v39 rule 4): as moveFloorNode, but a round outline (2 points, two half circles) stays round: both bulges
 * follow the new chord's half circle. Whether it then stays on the lot is the caller's check (curvesOnLot).
 */
export function moveOutlineNode<T extends Outlined>(shape: T, index: number, to: Vec2, lot: HasLot): T {
  if (shape.nodes.length !== 2) return moveFloorNode(shape, index, to, lot)
  const nodes = shape.nodes.map((p, i) => (i === index ? { x: to.x, z: to.z } : p))
  const half = distance(nodes[0], nodes[1]) / 2
  return withFloorBulges({ ...shape, nodes }, floorBulges(shape).map((bulge) => Math.sign(bulge) * half))
}
