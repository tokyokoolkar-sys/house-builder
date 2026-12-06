// An upper level's floor slab as plain numbers: its outline, the stair holes and voids cut out of
// it, and the closed solid that is left. Pure, tested.
import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping'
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
  if (slabHoles(doc, levelId).some((hole) => pointInPolygon(p, hole))) return false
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

/** Everything cut out of this level's slabs: the stair holes from below and the level's own voids. */
export function slabHoles(doc: HouseDoc, levelId: Id): Vec2[][] {
  if (levelIndex(doc, levelId) < 1) return []
  const voids = Object.values(doc.voids).filter((v) => v.levelId === levelId)
  return [...stairHoles(doc, levelId), ...voids.map((v) => v.nodes)]
}

/** One piece of floor: its outer edge and the holes inside it. */
interface Piece {
  outline: Vec2[]
  holes: Vec2[][]
}

/** The grid the clipper works on, in steps per metre: whole millimetres, then tenths of one. */
const COARSE = 1000
const FINE = 10000

const onGrid = (points: readonly Vec2[], steps: number): Polygon => [
  points.map((p) => [Math.round(p.x * steps), Math.round(p.z * steps)]),
]

/**
 * polygon-clipping can give up ("Unable to complete output ring") when an edge runs exactly through
 * another's corner, which a snapped 45° void does to a slab. Whole numbers make that rare, and no
 * shape tried has failed all three of these. Should one, the slab stays uncut rather than taking
 * the whole scene down on this and every later load.
 */
function difference(outline: readonly Vec2[], holes: readonly Vec2[][]): { steps: number; polygons: MultiPolygon } {
  const atOnce = (steps: number) => ({
    steps,
    polygons: polygonClipping.difference(onGrid(outline, steps), ...holes.map((hole) => onGrid(hole, steps))),
  })
  const oneByOne = () => ({
    steps: COARSE,
    polygons: holes.reduce<MultiPolygon>(
      (left, hole) => (left.length ? polygonClipping.difference(left, onGrid(hole, COARSE)) : left),
      [onGrid(outline, COARSE)],
    ),
  })
  for (const attempt of [() => atOnce(COARSE), () => atOnce(FINE), oneByOne]) {
    try {
      return attempt()
    } catch {
      // the next way in
    }
  }
  console.error('Could not cut these holes out of a slab', { outline, holes })
  // As the clipper would give it, without asking it again: positive area, the first point repeated.
  const ring = signedArea(outline) > 0 ? [...outline] : [...outline].reverse()
  return { steps: 1, polygons: [[[...ring, ring[0]].map((p) => [p.x, p.z])]] }
}

/**
 * The outline minus the union of the holes, as however many pieces are left. Holes may overlap,
 * touch, be concave, reach past the outline or run right across it. In what comes back no two edges
 * cross or lie on each other, outer rings wind with positive signedArea and holes the other way.
 */
function cut(outline: readonly Vec2[], holes: readonly Vec2[][]): Piece[] {
  const { steps, polygons } = difference(outline, holes)
  return polygons.map((polygon) => {
    // The clipper repeats each ring's first point at its end.
    const [outer, ...inner] = polygon.map((ring) => ring.slice(1).map(([x, z]) => ({ x: x / steps, z: z / steps })))
    return { outline: outer, holes: inner }
  })
}

const vectors = (ring: readonly Vec2[]) => ring.map((p) => new Vector2(p.x, p.z))

/** The pieces as triangles facing up. */
function floorOf(pieces: readonly Piece[]): [Vec2, Vec2, Vec2][] {
  return pieces.flatMap(({ outline, holes }) => {
    // The indices count through the outline and then each hole.
    const points = [outline, ...holes].flat()
    return ShapeUtils.triangulateShape(vectors(outline), holes.map(vectors)).map((face): [Vec2, Vec2, Vec2] => {
      const [a, b, c] = face.map((i) => points[i])
      // On x/z a positive area faces down.
      return signedArea([a, b, c]) > 0 ? [a, c, b] : [a, b, c]
    })
  })
}

/** Every edge of every ring, directed so that (-dz, dx) points away from the floor. */
function boundary(pieces: readonly Piece[]): [Vec2, Vec2][] {
  const rings = pieces.flatMap(({ outline, holes }) => [outline, ...holes])
  return rings.flatMap((ring) => ring.map((p, i): [Vec2, Vec2] => [ring[(i + 1) % ring.length], p]))
}

export interface SlabTriangles {
  /** x, y, z per corner, three corners per triangle */
  positions: Float32Array
  /** metres: u = x, v = z, as floorTriangles */
  uvs: Float32Array
  /** corner ranges: [0] the top, which takes the floor material; [1] the edge and underside, chalk */
  groups: [{ start: number; count: number }, { start: number; count: number }]
}

/** The closed solid, or solids, between heights `bottom` and `top`: the outline minus the holes. */
export function slabTriangles(
  outline: readonly Vec2[],
  holes: readonly Vec2[][],
  bottom: number,
  top: number,
): SlabTriangles {
  const corners: number[] = []
  const corner = (p: Vec2, y: number) => corners.push(p.x, y, p.z)
  const pieces = cut(outline, holes)
  const floor = floorOf(pieces)
  for (const triangle of floor) for (const p of triangle) corner(p, top)
  const topCount = corners.length / 3
  // The ceiling: the same triangles, wound the other way.
  for (const [a, b, c] of floor) for (const p of [a, c, b]) corner(p, bottom)
  for (const [p, q] of boundary(pieces)) {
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
