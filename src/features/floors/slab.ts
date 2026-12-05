// An upper level's floor slab as plain numbers: its outline, the stair holes under it,
// and the closed solid they make. Pure, tested.
import { ShapeUtils, Vector2 } from 'three'
import { WALL_THICKNESS } from '../../core/constants'
import { distance, pointInPolygon, signedArea } from '../../core/geometry'
import { levelIndex } from '../../core/levels'
import { stairFootprint } from '../../core/stairs'
import type { HouseDoc, Id, Vec2 } from '../../core/types'
import { roomsFor } from '../walls/useRooms'

/**
 * An automatic slab reaches this far past the outer wall face. Flush, its chalk edge would
 * lie in the same plane as the painted face of the wall below, and the two would flicker.
 */
export const SLAB_PROUD = 0.002

/** closer than this, two points are one */
const SAME = 1e-6
const SLIVER = 1e-8
/** how far to either side of an edge to look for floor */
const PROBE = 1e-5
/** caps the mitre of a corner that all but doubles back */
const MITRE_FLOOR = 0.1

/** A room pushed out to the outer face of the walls around it, mitred at its corners. */
export function slabOutline(polygon: readonly Vec2[]): Vec2[] {
  // Room polygons may repeat a point, and an edge without length has no direction to push.
  const ring = polygon.filter((p, i) => distance(p, polygon[(i + 1) % polygon.length]) > SAME)
  const way = Math.sign(signedArea(ring))
  const push = WALL_THICKNESS / 2 + SLAB_PROUD
  const normals = ring.map((p, i) => {
    const q = ring[(i + 1) % ring.length]
    const length = distance(p, q)
    return { x: (way * (q.z - p.z)) / length, z: (-way * (q.x - p.x)) / length }
  })
  return ring.map((p, i) => {
    const before = normals[(i + ring.length - 1) % ring.length]
    const after = normals[i]
    const scale = push / Math.max(MITRE_FLOOR, 1 + before.x * after.x + before.z * after.z)
    return { x: p.x + (before.x + after.x) * scale, z: p.z + (before.z + after.z) * scale }
  })
}

/**
 * True when this level's floor slab is solid at `p`: inside a room's slab outline (which reaches
 * the outer wall faces, so a wall's centre line under the room counts), and in no stair hole and
 * no void of this level. Always false on the ground, which has no slab. v5: decides whether an
 * opening below has "a floor above" (SPEC v5 Q5).
 */
export function slabCovers(doc: HouseDoc, levelId: Id, p: Vec2): boolean {
  if (levelIndex(doc, levelId) < 1) return false
  if (stairHoles(doc, levelId).some((hole) => pointInPolygon(p, hole))) return false
  if (Object.values(doc.voids).some((v) => v.levelId === levelId && pointInPolygon(p, v.nodes))) return false
  return roomsFor(doc, levelId).some((room) => pointInPolygon(p, slabOutline(room.polygon)))
}

/** What the stairs of the level below cut out of this level's slabs. */
export function stairHoles(doc: HouseDoc, levelId: Id): Vec2[][] {
  const index = levelIndex(doc, levelId)
  if (index < 1) return []
  const below = doc.levels[index - 1]
  return Object.values(doc.stairs)
    .filter((stair) => stair.levelId === below.id)
    .map((stair) => stairFootprint(stair, below.height))
}

const cross = (p: Vec2, q: Vec2) => p.x * q.z - p.z * q.x
const minus = (p: Vec2, q: Vec2) => ({ x: p.x - q.x, z: p.z - q.z })
const between = (p: Vec2, q: Vec2, t: number) => ({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t })
const edgesOf = (ring: readonly Vec2[]) => ring.map((a, i): [Vec2, Vec2] => [a, ring[(i + 1) % ring.length]])

/** The part of a convex polygon on one side of the line a→b: `keep` is the sign of the cross product there. */
function clip(polygon: readonly Vec2[], a: Vec2, b: Vec2, keep: number): Vec2[] {
  const depth = (p: Vec2) => keep * cross(minus(b, a), minus(p, a))
  return edgesOf(polygon).flatMap(([from, to]) => {
    const [d1, d2] = [depth(from), depth(to)]
    const kept = d1 >= 0 ? [from] : []
    if (d1 * d2 < 0) kept.push(between(from, to, d1 / (d1 - d2)))
    return kept
  })
}

/** A convex piece with a convex hole taken out of it, as convex pieces. */
function without(piece: Vec2[], hole: readonly Vec2[]): Vec2[][] {
  const inward = Math.sign(signedArea(hole))
  const outside: Vec2[][] = []
  let rest = piece
  for (const [a, b] of edgesOf(hole)) {
    outside.push(clip(rest, a, b, -inward))
    rest = clip(rest, a, b, inward)
  }
  return outside.filter((part) => part.length >= 3 && Math.abs(signedArea(part)) > SLIVER)
}

/** The floor left of the outline once the holes are out, as triangles facing up. */
function floorOf(outline: readonly Vec2[], holes: readonly Vec2[][]): [Vec2, Vec2, Vec2][] {
  const faces = ShapeUtils.triangulateShape(outline.map((p) => new Vector2(p.x, p.z)), [])
  let pieces = faces.map((face) => face.map((i) => outline[i]))
  for (const hole of holes) pieces = pieces.flatMap((piece) => without(piece, hole))
  return pieces.flatMap((piece) =>
    piece.slice(2).map((c, i): [Vec2, Vec2, Vec2] => {
      const [a, b] = [piece[0], piece[i + 1]]
      // On x/z a positive area faces down.
      return signedArea([a, b, c]) > 0 ? [a, c, b] : [a, b, c]
    }),
  )
}

function inside(ring: readonly Vec2[], p: Vec2): boolean {
  let within = false
  for (const [a, b] of edgesOf(ring)) {
    if (a.z > p.z !== b.z > p.z && p.x < a.x + ((p.z - a.z) * (b.x - a.x)) / (b.z - a.z)) within = !within
  }
  return within
}

/**
 * Every stretch of edge with floor on exactly one side, directed so that (-dz, dx) points away
 * from the floor. All edges are cut wherever they meet and each stretch is asked what lies
 * beside it, so holes that reach past, lie along or overlap each other need no special cases.
 */
function boundary(outline: readonly Vec2[], holes: readonly Vec2[][]): [Vec2, Vec2][] {
  const floor = (p: Vec2) => inside(outline, p) && !holes.some((hole) => inside(hole, p))
  const edges = [outline, ...holes].flatMap(edgesOf)
  const found = new Map<string, [Vec2, Vec2]>()
  const key = (p: Vec2) => `${p.x.toFixed(5)},${p.z.toFixed(5)}`

  for (const [a, b] of edges) {
    const along = minus(b, a)
    const length = distance(a, b)
    const share = (p: Vec2) => ((p.x - a.x) * along.x + (p.z - a.z) * along.z) / length ** 2
    const cuts = [0, 1]
    for (const [c, d] of edges) {
      const other = minus(d, c)
      const turn = cross(along, other)
      if (Math.abs(turn) > SLIVER) {
        const onOther = cross(minus(c, a), along) / turn
        if (onOther >= -SAME && onOther <= 1 + SAME) cuts.push(cross(minus(c, a), other) / turn)
      } else if (Math.abs(cross(minus(c, a), along)) / length < SAME) cuts.push(share(c), share(d))
    }
    const sorted = cuts.filter((t) => t >= 0 && t <= 1).sort((s, t) => s - t)
    for (let i = 0; i + 1 < sorted.length; i++) {
      if ((sorted[i + 1] - sorted[i]) * length <= PROBE) continue
      const [p, q] = [between(a, b, sorted[i]), between(a, b, sorted[i + 1])]
      const middle = between(p, q, 0.5)
      const step = { x: (-(q.z - p.z) / distance(p, q)) * PROBE, z: ((q.x - p.x) / distance(p, q)) * PROBE }
      const ahead = floor({ x: middle.x + step.x, z: middle.z + step.z })
      const behind = floor(minus(middle, step))
      // Two edges lying on each other give the same stretch once.
      if (ahead !== behind) found.set([key(p), key(q)].sort().join(' '), ahead ? [q, p] : [p, q])
    }
  }
  return [...found.values()]
}

export interface SlabTriangles {
  /** x, y, z per corner, three corners per triangle */
  positions: Float32Array
  /** metres: u = x, v = z, as floorTriangles */
  uvs: Float32Array
  /** corner ranges: [0] the top, which takes the floor material; [1] the edge and underside, chalk */
  groups: [{ start: number; count: number }, { start: number; count: number }]
}

/** The closed solid between heights `bottom` and `top`: the outline minus the holes. */
export function slabTriangles(
  outline: readonly Vec2[],
  holes: readonly Vec2[][],
  bottom: number,
  top: number,
): SlabTriangles {
  const corners: number[] = []
  const corner = (p: Vec2, y: number) => corners.push(p.x, y, p.z)
  const floor = floorOf(outline, holes)
  for (const triangle of floor) for (const p of triangle) corner(p, top)
  const topCount = corners.length / 3
  // The ceiling: the same triangles, wound the other way.
  for (const [a, b, c] of floor) for (const p of [a, c, b]) corner(p, bottom)
  for (const [p, q] of boundary(outline, holes)) {
    corner(p, bottom)
    corner(q, bottom)
    corner(q, top)
    corner(p, bottom)
    corner(q, top)
    corner(p, top)
  }

  const positions = Float32Array.from(corners)
  const uvs = Float32Array.from(corners.filter((_, i) => i % 3 !== 1))
  return {
    positions,
    uvs,
    groups: [
      { start: 0, count: topCount },
      { start: topCount, count: positions.length / 3 - topCount },
    ],
  }
}
