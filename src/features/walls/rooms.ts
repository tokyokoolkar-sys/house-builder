// Rooms are the bounded faces of the planar graph the walls draw. Never stored.
import { signedArea } from '../../core/geometry'
import type { HouseDoc, Id, Vec2, Wall } from '../../core/types'
import { meetingPoints, orderAlong, pointKey, samePoint } from './planar'

export interface Room {
  /** stable: the sorted wall ids, joined */
  id: string
  /** wound so that signedArea is positive; the first point is not repeated */
  polygon: Vec2[]
  wallIds: Id[]
}

const MIN_ROOM_AREA = 0.5

interface Graph {
  points: Map<string, Vec2>
  /** vertex → neighbouring vertex → the wall that joins them */
  edges: Map<string, Map<string, Id>>
}

/** A wall stretch walked in one direction. */
interface HalfEdge {
  from: string
  to: string
  wallId: Id
}

function buildGraph(walls: readonly Wall[]): Graph {
  const graph: Graph = { points: new Map(), edges: new Map() }
  const vertex = (p: Vec2) => {
    const key = pointKey(p)
    if (!graph.points.has(key)) {
      graph.points.set(key, { x: p.x, z: p.z })
      graph.edges.set(key, new Map())
    }
    return key
  }
  // By id, so that where walls overlap the same one is named every time.
  const usable = walls.filter((w) => !samePoint(w.a, w.b)).sort((p, q) => (p.id < q.id ? -1 : 1))
  for (const wall of usable) {
    // The tools leave junctions at wall ends; a hand-built doc may not.
    const meetings = usable.flatMap((o) => (o === wall ? [] : meetingPoints(wall.a, wall.b, o.a, o.b)))
    const points = orderAlong(wall.a, wall.b, [wall.a, wall.b, ...meetings])
    for (let i = 0; i + 1 < points.length; i++) {
      const [u, v] = [vertex(points[i]), vertex(points[i + 1])]
      if (graph.edges.get(u)!.has(v)) continue
      graph.edges.get(u)!.set(v, wall.id)
      graph.edges.get(v)!.set(u, wall.id)
    }
  }
  return graph
}

/** Every face boundary, each half-edge used by exactly one of them. */
function traceFaces({ points, edges }: Graph): HalfEdge[][] {
  const around = new Map<string, string[]>()
  for (const [key, neighbours] of edges) {
    const centre = points.get(key)!
    const angle = (other: string) => Math.atan2(points.get(other)!.z - centre.z, points.get(other)!.x - centre.x)
    around.set(
      key,
      [...neighbours.keys()].sort((p, q) => angle(p) - angle(q)),
    )
  }

  const visited = new Set<string>()
  const faces: HalfEdge[][] = []
  for (const [start, neighbours] of around) {
    for (const first of neighbours) {
      let [u, v] = [start, first]
      const face: HalfEdge[] = []
      while (!visited.has(`${u}>${v}`)) {
        visited.add(`${u}>${v}`)
        face.push({ from: u, to: v, wallId: edges.get(u)!.get(v)! })
        const next = around.get(v)!
        // Turn to the neighbour just before the way back, in angle order.
        ;[u, v] = [v, next[(next.indexOf(u) + next.length - 1) % next.length]]
      }
      if (face.length) faces.push(face)
    }
  }
  return faces
}

const reverses = (p: HalfEdge, q: HalfEdge) => p.from === q.to && p.to === q.from

/** The boundary without the dead-end walls it walks into and straight back out of. */
function withoutSpurs(face: readonly HalfEdge[]): HalfEdge[] {
  const kept: HalfEdge[] = []
  for (const edge of face) {
    if (kept.length && reverses(kept[kept.length - 1], edge)) kept.pop()
    else kept.push(edge)
  }
  // A spur may also straddle the point where the walk started.
  let start = 0
  let end = kept.length
  while (end - start > 1 && reverses(kept[end - 1], kept[start])) {
    start++
    end--
  }
  return kept.slice(start, end)
}

/** The same ring started at its lowest x, then z, so equal docs give equal polygons. */
function fromLowest(polygon: Vec2[]): Vec2[] {
  let first = 0
  polygon.forEach((p, i) => {
    if ((p.x - polygon[first].x || p.z - polygon[first].z) < 0) first = i
  })
  return [...polygon.slice(first), ...polygon.slice(0, first)]
}

export function computeRooms(doc: HouseDoc): Room[] {
  const graph = buildGraph(Object.values(doc.walls))
  const rooms: Room[] = []
  for (const face of traceFaces(graph)) {
    const boundary = withoutSpurs(face)
    const polygon = boundary.map((edge) => ({ ...graph.points.get(edge.from)! }))
    // The outer face of each group of walls is wound the other way, so it is negative.
    if (signedArea(polygon) < MIN_ROOM_AREA) continue
    const wallIds = [...new Set(boundary.map((edge) => edge.wallId))].sort()
    rooms.push({ id: wallIds.join('|'), polygon: fromLowest(polygon), wallIds })
  }
  return rooms.sort((p, q) => (p.id < q.id ? -1 : 1))
}
