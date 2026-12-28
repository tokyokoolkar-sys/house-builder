// v15 rules 6 and 9: where a railing point lands. An object catch first (wall ends, midpoints, faces, guides; the
// walls profile, with Ctrl turning it off), then the corners and edges of the level's floors and flat roofs, else the
// point as given. Pure enough to test: it reads the store and the snap settings, and nothing else.
import { Vector3, type Ray } from 'three'
import { snapsOff } from '../../core/noSnap'
import { useHouse } from '../../core/store'
import type { Id, Vec2 } from '../../core/types'
import { clearSnapMark, snapPlanPoint } from '../snapping'
import type { EdgeCandidate } from './railingEdges'
import { distanceToSegment, SNAP_CORNER, snapRailingPoint } from './railingPlace'

export interface RailingSnapRequest {
  /** the height of the plane the point is on, for the marker */
  y: number
  /** the snap reach in metres at the point */
  radius: number
  ctrlKey?: boolean
  /** a railing being dragged: its own nodes are not targets */
  exclude?: ReadonlySet<Id>
  /** the edges drawn at this height that are another storey's: the flat roof one stands on */
  edges?: readonly EdgeCandidate[]
}

export function railingSnap(point: Vec2, levelId: Id, request: RailingSnapRequest): Vec2 {
  // The identity grid: with no object catch the point comes back as it was, and the outline snap below decides.
  const caught = snapPlanPoint({ ...request, point, levelId, profile: 'walls', grid: (p) => p })
  // v56 (SPEC v56 rule 11): with Alt held it is the pointer's own centimetre.
  if (snapsOff() || caught.x !== point.x || caught.z !== point.z) return caught
  return snapRailingPoint(point, useHouse.getState().doc, levelId, SNAP_CORNER, request.edges?.map(({ nodes }) => nodes))
}

/** a catch this near the edge, metres, is on it */
const ON_IT = 1e-3
const [a, b, on] = [new Vector3(), new Vector3(), new Vector3()]

/** The point of an edge nearest the ray: where one points at it, however far off and flat it is seen. */
function pointOnEdge({ nodes, y }: EdgeCandidate, ray: Ray): Vec2 {
  let [best, least] = [nodes[0], Infinity]
  for (let i = 1; i < nodes.length; i++) {
    const away = ray.distanceSqToSegment(a.set(nodes[i - 1].x, y, nodes[i - 1].z), b.set(nodes[i].x, y, nodes[i].z), undefined, on)
    if (away < least) [best, least] = [{ x: on.x, z: on.z }, away]
  }
  return best
}

/**
 * Where a piece along an edge begins or ends (SPEC v55 rule 48), the pointer being on that edge: always on it, at its corner within
 * SNAP_CORNER, else at what the object snap catches there, else where one points.
 */
export function edgeSnap(edge: EdgeCandidate, ray: Ray, radiusAt: (x: number, y: number, z: number) => number): Vec2 {
  const point = pointOnEdge(edge, ray)
  const corner = [edge.nodes[0], edge.nodes[edge.nodes.length - 1]].find((end) => Math.hypot(end.x - point.x, end.z - point.z) <= SNAP_CORNER)
  const caught = corner ?? snapPlanPoint({ y: edge.y, radius: radiusAt(point.x, edge.y, point.z), point, levelId: edge.levelId, profile: 'walls', grid: (p) => p })
  if (!corner && nearestOf(edge.nodes, caught) <= ON_IT) return caught
  clearSnapMark()
  return corner ? { x: corner.x, z: corner.z } : point
}

const nearestOf = (nodes: readonly Vec2[], p: Vec2) => Math.min(...nodes.slice(1).map((end, i) => distanceToSegment(p, nodes[i], end)))
