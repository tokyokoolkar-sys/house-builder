// Adding a point by double-click (SPEC v8 Q19): on the edge of a floor, void or roof, or in a wall.
import { WALL_THICKNESS } from '../../core/constants'
import { distance } from '../../core/geometry'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, ShapeKind, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { floorBulges } from '../../features/floors/floorOutline'
import { eaveSupports } from '../../features/roofs/roofEdges'
import { drawnStyle } from '../../features/roofs/roofGeometry'
import { edgeOf, pointInPolygon, sampleOutline } from '../../features/roofs/outline'
import { hasSmooth, resolveSmooth, smoothWith } from '../../features/roofs/smoothPoints'
import { arcLength, closestAlong, pointAt, subBulge } from '../../features/walls/arc'
import { splitWall } from '../../features/walls/graph'
import { brokenText, newlyBroken } from '../../features/openings/stand'

/** how far from an edge, in plan, a double-click still means that edge */
const EDGE_REACH = 0.3
/** a point this close to a node is that node */
const NODE_REACH = 0.1
const WALL_STEP = 0.05

const insertAt = <T>(list: readonly T[], i: number, value: T) => [...list.slice(0, i), value, ...list.slice(i)]

/**
 * Adds a node on the edge nearest to `p`, as one commit. False when `p` is by no edge (or on a node);
 * true when the double-click was this shape's, added or refused with a toast.
 */
export function addShapePoint(kind: ShapeKind, id: Id, p: Vec2): boolean {
  const { doc, commit } = useHouse.getState()
  const shape = doc[`${kind}s`][id]
  if (!shape) return false
  const roof = kind === 'roof' ? doc.roofs[id] : null
  // v19: a floor's curved edges split as a roof's do; v39 a void's too.
  const floor = kind === 'floor' ? doc.floors[id] : kind === 'void' ? doc.voids[id] : null
  const bulges = roof?.bulges ?? (floor ? floorBulges(floor) : [])
  // v46 (SPEC v46 rules 6, 15): found on the edges as drawn, curves through a floor's or a flat roof's Smooth points
  // worked out (a pitched roof and a void draw theirs Sharp).
  const smooth = roof ? (drawnStyle(roof) === 'flat' ? roof.smooth : undefined) : kind === 'floor' ? doc.floors[id]?.smooth : undefined
  const drawn = resolveSmooth(shape.nodes, bulges, smooth)

  // A roof's visible edge, the eave, lies its overhang beyond the outer wall face: outside only.
  const outside = roof !== null && !pointInPolygon(p, sampleOutline(drawn.nodes, drawn.bulges))
  // v12: past the outer face of the wall under each edge, however thick. R2: a pitched edge's eave is measured from
  // the outer face the roof is really built on (eaveSupports: after the shallow-corner rule, and half a plain wall
  // when it falls back to its drawn outline), exactly; a flat one's from its support, at least half a plain wall out.
  const supports = roof ? eaveSupports(doc, roof) : []
  const pitched = roof !== null && drawnStyle(roof) !== 'flat'
  let best: { edge: number; along: number; at: Vec2; away: number } | null = null
  drawn.edge.forEach((i, k) => {
    // Along a stored edge drawn as one arc (both ends Sharp) `along` is along that edge itself: what splits its bulge.
    const curve = edgeOf(drawn.nodes, drawn.bulges, k)
    const along = closestAlong(curve, p)
    const at = pointAt(curve, along)
    const away = distance(p, at)
    const face = pitched ? supports[i] : Math.max(WALL_THICKNESS / 2, supports[i] ?? 0)
    const reach = EDGE_REACH + (outside ? roof.overhangs[i] + face : 0)
    if (away <= reach && (!best || away < best.away)) best = { edge: i, along, at, away }
  })
  // TypeScript does not follow assignments made inside the callback.
  const found = best as { edge: number; along: number; at: Vec2 } | null
  if (!found || shape.nodes.some((node) => distance(node, found.at) < NODE_REACH)) return false

  // v15: a shed and a butterfly stand on a rectangle, as a gable does.
  const refusal =
    roof?.style === 'gable'
      ? 'Gable roofs need exactly 4 points'
      : roof?.style === 'shed'
        ? 'Shed roofs need exactly 4 points'
        : roof?.style === 'butterfly'
          ? 'Butterfly roofs need exactly 4 points'
          : roof?.style === 'cone'
            ? "A cone roof can't gain a point"
            : null
  if (refusal) {
    useUI.getState().toast(refusal)
    return true
  }
  const { edge, along, at } = found
  // An edge with a Smooth end is worked out from its points, never its bulge: its two halves store none.
  const worked = !!(smooth?.[edge] || smooth?.[(edge + 1) % shape.nodes.length])
  commit('Add point', (draft) => {
    draft[`${kind}s`][id].nodes = insertAt(shape.nodes, edge + 1, at)
    // v46 (SPEC v46 rule 15): on an edge with a Smooth end the new point is Smooth; between two Sharp points, Sharp.
    if (smooth && hasSmooth(smooth) && kind !== 'void') {
      const target = kind === 'roof' ? draft.roofs[id] : draft.floors[id]
      const flag = !!(smooth[edge] || smooth[(edge + 1) % shape.nodes.length])
      const next = smoothWith(smooth, shape.nodes.length, edge + 1, flag)
      if (next) target.smooth = next
      else delete target.smooth
    } else if (roof?.smooth) {
      // A pitched roof keeps its Smooth points unused (rule 7): the new point is Sharp.
      draft.roofs[id].smooth = smoothWith(roof.smooth, roof.nodes.length, edge + 1, false)
    }
    if (floor?.bulges) {
      // Both halves stay on the edge's circle; a straight edge splits into two straight ones.
      const curve = edgeOf(shape.nodes, bulges, edge)
      const halves = insertAt(bulges, edge + 1, curve.bulge === 0 || worked ? 0 : subBulge(curve, along, arcLength(curve)))
      if (curve.bulge !== 0) halves[edge] = worked ? 0 : subBulge(curve, 0, along)
      ;(kind === 'void' ? draft.voids[id] : draft.floors[id]).bulges = halves
    }
    if (!roof) return
    const curve = edgeOf(shape.nodes, bulges, edge)
    // Both halves stay on the edge's circle, and both keep its overhang.
    const halves = insertAt(bulges, edge + 1, worked ? 0 : subBulge(curve, along, arcLength(curve)))
    halves[edge] = worked ? 0 : subBulge(curve, 0, along)
    draft.roofs[id].bulges = halves
    draft.roofs[id].overhangs = insertAt(roof.overhangs, edge + 1, roof.overhangs[edge])
  })
  useUI.getState().setHoveredNode(null)
  useUI.getState().setPickedNode(null)
  return true
}

/** Splits the wall at `p`, its distance from the nearer end rounded to 0.05 m, as one commit. */
export function addWallPoint(wallId: Id, p: Vec2): void {
  const { doc, commit } = useHouse.getState()
  const wall = doc.walls[wallId]
  if (!wall) return
  const length = arcLength(wall)
  const along = closestAlong(wall, p)
  const step = (metres: number) => Math.round(metres / WALL_STEP) * WALL_STEP
  const snapped = along <= length / 2 ? step(along) : length - step(length - along)
  if (snapped < WALL_STEP / 2 || snapped > length - WALL_STEP / 2) return

  const next: HouseDoc = { ...doc, walls: { ...doc.walls }, openings: { ...doc.openings }, shapes: { ...doc.shapes }, repeats: structuredClone(doc.repeats) }
  splitWall(next, wall, [pointAt(wall, snapped)])
  // v44 (SPEC v44 F7): a plain split inside an opening is fine while it still stands (an arch does not cross a joint).
  const broken = newlyBroken(doc, next)
  if (broken) return useUI.getState().toast(brokenText(next, broken))
  commit('Add point', (draft) => {
    draft.walls = structuredClone(next.walls)
    draft.openings = structuredClone(next.openings)
    draft.shapes = structuredClone(next.shapes)
    // v13: a split member wall stays in its repeat.
    draft.repeats = next.repeats
  })
}
