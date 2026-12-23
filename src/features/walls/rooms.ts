// Rooms are the bounded faces of the planar graph the walls draw. Never stored.
import { distance, signedArea } from '../../core/geometry'
import type { HouseDoc, Id, RoomWall, Side, Vec2, Wall } from '../../core/types'
import { arcLength, arcOf, closestAlong, meetingPoints, orderAlong, pointAt, polyline, subBulge, tangentAt, type Curve } from './arc'
import { keysBeside, pointKey, samePoint, TOLERANCE } from './planar'

export interface Room {
  /** stable: the sorted wall ids, joined */
  id: string
  /** wound so that signedArea is positive; the first point is not repeated */
  polygon: Vec2[]
  /**
   * The same boundary as corners joined by edges, wound the same way: edge i runs
   * from nodes[i] to nodes[(i + 1) % n] and bends by bulges[i] (as Wall.bulge).
   * Straight edges in one line are merged, so a plain rectangle has 4 nodes.
   */
  outline: { nodes: Vec2[]; bulges: number[] }
  wallIds: Id[]
}

const MIN_ROOM_AREA = 0.5
/** radians; walls leaving a point closer than this are told apart by how they curve */
const SAME_HEADING = 1e-6

/** A wall stretch walked in one direction. */
interface HalfEdge {
  wallId: Id
  /** walked from the wall's a towards its b: the face lies on the wall's right (its left face is outside) */
  forward: boolean
  /** vertex keys */
  from: string
  to: string
  /** where it starts, and how it bends on the way (as Wall.bulge) */
  start: Vec2
  bulge: number
  /** the sampled stretch, without the point at `to` */
  points: Vec2[]
  /** the direction it sets off in */
  heading: number
  /** how fast the heading grows as it goes: 0 straight */
  curvature: number
  twin: HalfEdge
}

/** vertex → the half-edges leaving it, in the order they leave */
type Graph = Map<string, HalfEdge[]>

function setOff(curve: Curve): Pick<HalfEdge, 'heading' | 'curvature'> {
  const { x, z } = tangentAt(curve, 0)
  let heading = Math.atan2(z, x)
  // Due west must not sort first or last depending on the sign of a zero.
  if (heading <= SAME_HEADING - Math.PI) heading += 2 * Math.PI
  const arc = arcOf(curve)
  return { heading, curvature: arc ? Math.sign(arc.sweep) / arc.radius : 0 }
}

// Where two set off the same way, the one curving to the smaller angle comes first.
const leavingOrder = (p: HalfEdge, q: HalfEdge) =>
  Math.abs(p.heading - q.heading) > SAME_HEADING ? p.heading - q.heading : p.curvature - q.curvature

function buildGraph(walls: readonly Wall[]): Graph {
  const vertices = new Map<string, Vec2>()
  const graph: Graph = new Map()
  const vertex = (p: Vec2) => {
    const key = pointKey(p)
    if (vertices.has(key)) return key
    // A corner read twice, as a wall's end and as a crossing rounded to the nanometre, can fall in two cells side by side.
    const beside = keysBeside(p).find((other) => vertices.has(other) && distance(vertices.get(other)!, p) <= TOLERANCE)
    if (beside) return beside
    vertices.set(key, { x: p.x, z: p.z })
    graph.set(key, [])
    return key
  }
  /** the middle of each stretch kept: two walls can join the same two points */
  const middles = new Map<string, Vec2[]>()
  // By id, so that where walls overlap the same one is named every time.
  const usable = walls.filter((w) => !samePoint(w.a, w.b)).sort((p, q) => (p.id < q.id ? -1 : 1))
  for (const wall of usable) {
    // The tools leave junctions at wall ends; a hand-built doc may not.
    const meetings = usable.flatMap((o) => (o === wall ? [] : meetingPoints(wall, o)))
    const cuts = orderAlong(wall, [wall.a, wall.b, ...meetings])
    for (let i = 0; i + 1 < cuts.length; i++) {
      const [a, b] = [cuts[i], cuts[i + 1]]
      const [from, to] = [vertex(a), vertex(b)]
      const bulge = subBulge(wall, closestAlong(wall, a), closestAlong(wall, b))
      const piece = { a: vertices.get(from)!, b: vertices.get(to)!, bulge }

      const pair = [from, to].sort().join('>')
      const middle = pointAt(piece, arcLength(piece) / 2)
      const taken = middles.get(pair) ?? []
      if (taken.some((other) => distance(other, middle) <= TOLERANCE)) continue
      middles.set(pair, [...taken, middle])

      // Sampled once, so the rooms on both sides of a wall share their points exactly.
      const points = polyline(piece)
      const back = { a: piece.b, b: piece.a, bulge: -bulge }
      const there = {
        wallId: wall.id,
        forward: true,
        from,
        to,
        start: piece.a,
        bulge,
        points: points.slice(0, -1),
        ...setOff(piece),
      } as HalfEdge
      const here = {
        wallId: wall.id,
        forward: false,
        from: to,
        to: from,
        start: piece.b,
        bulge: -bulge,
        points: points.slice(1).reverse(),
        ...setOff(back),
      } as HalfEdge
      there.twin = here
      here.twin = there
      graph.get(from)!.push(there)
      graph.get(to)!.push(here)
    }
  }
  for (const leaving of graph.values()) leaving.sort(leavingOrder)
  return graph
}

/** Every face boundary, each half-edge used by exactly one of them. */
function traceFaces(graph: Graph): HalfEdge[][] {
  const visited = new Set<HalfEdge>()
  const faces: HalfEdge[][] = []
  for (const leaving of graph.values()) {
    for (const first of leaving) {
      let edge = first
      const face: HalfEdge[] = []
      while (!visited.has(edge)) {
        visited.add(edge)
        face.push(edge)
        const next = graph.get(edge.to)!
        // Turn to the one just before the way back, in leaving order.
        edge = next[(next.indexOf(edge.twin) + next.length - 1) % next.length]
      }
      if (face.length) faces.push(face)
    }
  }
  return faces
}

const reverses = (p: HalfEdge, q: HalfEdge) => p.twin === q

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

/** Corners and bends of a boundary, with a straight run through a junction merged into one edge. */
function outlineOf(boundary: readonly HalfEdge[]): Room['outline'] {
  const nodes: Vec2[] = []
  const bulges: number[] = []
  boundary.forEach((edge, i) => {
    const before = boundary[(i + boundary.length - 1) % boundary.length]
    const passesStraight =
      boundary.length > 3 && edge.bulge === 0 && before.bulge === 0 && Math.abs(turn(before, edge)) <= SAME_HEADING
    if (passesStraight) return
    nodes.push({ ...edge.start })
    bulges.push(edge.bulge)
  })
  return { nodes, bulges }
}

/** The heading change from one straight edge into the next, in radians. */
function turn(before: HalfEdge, edge: HalfEdge): number {
  const delta = edge.heading - before.heading
  return Math.atan2(Math.sin(delta), Math.cos(delta))
}

/** The closed faces the walls draw, each boundary without its dead ends. */
function* boundedFaces(walls: readonly Wall[]): Generator<{ boundary: HalfEdge[]; polygon: Vec2[] }> {
  for (const face of traceFaces(buildGraph(walls))) {
    const boundary = withoutSpurs(face)
    const polygon = boundary.flatMap((edge) => edge.points.map((p) => ({ ...p })))
    // The outer face of each group of walls is wound the other way, so it is negative.
    if (signedArea(polygon) >= MIN_ROOM_AREA) yield { boundary, polygon }
  }
}

export function computeRooms(doc: HouseDoc): Room[] {
  const rooms: Room[] = []
  for (const { boundary, polygon } of boundedFaces(Object.values(doc.walls))) {
    const wallIds = [...new Set(boundary.map((edge) => edge.wallId))].sort()
    rooms.push({ id: wallIds.join('|'), polygon: fromLowest(polygon), outline: outlineOf(boundary), wallIds })
  }
  return rooms.sort((p, q) => (p.id < q.id ? -1 : 1))
}

/** v49: a closed face of some walls, as a room is, with the walls its boundary walks and which side of each. */
export interface Face {
  /** wound so that signedArea is positive, started at its lowest point (as a room's) */
  polygon: Vec2[]
  /** its corners and bends as a room's, started where the walk starts */
  outline: Room['outline']
  /** each wall the boundary walks and the side it walks it on, by id then side (a wall walked both ways: both) */
  walls: RoomWall[]
}

/**
 * v49 (round 3 Q2): the faces these walls close, read from the way each boundary walks its walls (a room lies on the
 * right of a wall it walks from a to b, as the anticlockwise walk keeps it on its right), never from where its middle
 * is: an L room's notch wall has the room on its inside though the room's centroid lies beyond it.
 */
export function facesOf(walls: readonly Wall[]): Face[] {
  const faces: Face[] = []
  for (const { boundary, polygon } of boundedFaces(walls)) {
    const seen = new Map<string, RoomWall>()
    for (const edge of boundary) {
      const side: Side = edge.forward ? 'right' : 'left'
      seen.set(`${edge.wallId}|${side}`, { id: edge.wallId, side })
    }
    const sorted = [...seen.values()].sort((p, q) => (p.id < q.id ? -1 : p.id > q.id ? 1 : p.side < q.side ? -1 : p.side > q.side ? 1 : 0))
    faces.push({ polygon: fromLowest(polygon), outline: outlineOf(boundary), walls: sorted })
  }
  return faces
}

/**
 * v22 (SPEC v22 N3): the outside boundary of each group of walls that closes at least one room, on the centre lines,
 * without the dead-end walls it walks out along. Wound the other way from a room (negative area), so that the outside
 * is on the same side of each edge as a room's inside is. Never stored; read by the plan's dimensions only.
 */
export function computeOutlines(doc: HouseDoc): Pick<Room, 'polygon' | 'wallIds'>[] {
  const outlines: Pick<Room, 'polygon' | 'wallIds'>[] = []
  for (const face of traceFaces(buildGraph(Object.values(doc.walls)))) {
    const boundary = withoutSpurs(face)
    const polygon = boundary.flatMap((edge) => edge.points.map((p) => ({ ...p })))
    if (signedArea(polygon) > -MIN_ROOM_AREA) continue
    outlines.push({ polygon: fromLowest(polygon), wallIds: [...new Set(boundary.map((edge) => edge.wallId))].sort() })
  }
  return outlines
}
