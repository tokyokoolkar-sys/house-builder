// What holds up each edge of a flat roof, as the distance from the drawn line out to its outer face.
// A flat roof's overhang is measured from that face, so overhang 0 is flush with what is really
// there: a wall's outer face, a column's, or the drawn line itself when nothing stands under the edge.
// A terrace edge with a wall of the level above standing on it stops at the drawn line, inside that
// wall, so it never shows in the room behind.
import { signedArea } from '../../core/geometry'
import { levelAbove, wallsOnLevel } from '../../core/levels'
import type { HouseDoc, RoofShape, Vec2, Wall } from '../../core/types'
import { WALL_THICKNESS } from '../../core/constants'
import { faceToward, wallThickness } from '../../core/wallFaces'

/** closer than this to an edge's line, in metres, is on it */
const ON_LINE = 0.01
/** a terrace edge stops at the drawn line only when a wall of the level above covers at least this share of it */
const COVERED = 0.5

const near = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z) <= ON_LINE

/** A straight wall on an edge's line, and the stretch of the edge it stands along, in metres from the edge's start. */
interface Stretch {
  from: number
  to: number
  wall: Wall
}

/** The straight walls on the line a→b, each with the stretch of the edge it stands along, and the edge's length. */
function stretchesOn(walls: readonly Wall[], a: Vec2, b: Vec2): { length: number; stretches: Stretch[] } {
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  if (length === 0) return { length, stretches: [] }
  const along = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
  const offLine = (p: Vec2) => Math.abs((p.x - a.x) * along.z - (p.z - a.z) * along.x)
  const at = (p: Vec2) => (p.x - a.x) * along.x + (p.z - a.z) * along.z
  // Both ends must be on the line: a wall that only ends on it (a T-junction) does not stand along it.
  const stretches = walls
    .filter((w) => w.bulge === 0 && offLine(w.a) <= ON_LINE && offLine(w.b) <= ON_LINE)
    .map((wall) => ({ from: Math.max(0, Math.min(at(wall.a), at(wall.b))), to: Math.min(length, Math.max(at(wall.a), at(wall.b))), wall }))
    .filter(({ from, to }) => to > from)
    .sort((p, q) => p.from - q.from)
  return { length, stretches }
}

/** The walls on a curved edge's arc, drawn either way round. */
function onArc(walls: readonly Wall[], a: Vec2, b: Vec2, bulge: number): Wall[] {
  return walls.filter(
    (w) => (near(w.a, a) && near(w.b, b) && Math.abs(w.bulge - bulge) <= ON_LINE) || (near(w.a, b) && near(w.b, a) && Math.abs(w.bulge + bulge) <= ON_LINE),
  )
}

/** The walls that cover a straight edge by COVERED or more of its length (the terrace rule); a curved edge's walls on its arc; else none. */
function covering(walls: readonly Wall[], a: Vec2, b: Vec2, bulge: number): Wall[] {
  if (bulge !== 0) return onArc(walls, a, b, bulge)
  const { length, stretches } = stretchesOn(walls, a, b)
  let covered = 0
  let reached = 0
  for (const { from, to } of stretches) {
    covered += Math.max(0, to - Math.max(from, reached))
    reached = Math.max(reached, to)
  }
  return covered >= COVERED * length ? stretches.map(({ wall }) => wall) : []
}

/** The walls that hold an edge up: a straight edge's walls on its line, each standing along more of it than its own thickness; a curved edge's walls on its arc. */
function holding(walls: readonly Wall[], a: Vec2, b: Vec2, bulge: number): Wall[] {
  if (bulge !== 0) return onArc(walls, a, b, bulge)
  return stretchesOn(walls, a, b)
    .stretches.filter(({ from, to, wall }) => to - from > wallThickness(wall))
    .map(({ wall }) => wall)
}

/** Per edge (edge i runs from node i to the next): its wall's outer face (v12: that wall's own), a column's half width, or 0. */
export function edgeSupports(doc: HouseDoc, roof: Pick<RoofShape, 'levelId' | 'nodes' | 'bulges'>): number[] {
  const walls = wallsOnLevel(doc, roof.levelId)
  const above = levelAbove(doc, roof.levelId)
  // A tall wall rising through both levels holds the roof up; it does not stand on it.
  const upstairs = above ? wallsOnLevel(doc, above.id).filter((w) => !walls.includes(w)) : []
  const columns = Object.values(doc.columns).filter((column) => column.levelId === roof.levelId)
  const count = roof.nodes.length
  const way = Math.sign(signedArea(roof.nodes)) || 1
  return roof.nodes.map((a, i) => {
    const b = roof.nodes[(i + 1) % count]
    const bulge = roof.bulges[i] ?? 0
    if (covering(upstairs, a, b, bulge).length) return 0
    const under = holding(walls, a, b, bulge)
    if (under.length) {
      // The face out of the roof's outline (as slab.ts grows a ring), straight or curved.
      const outward = { x: way * (b.z - a.z), z: -way * (b.x - a.x) }
      return Math.max(...under.map((w) => faceToward(w, outward)))
    }
    if (bulge !== 0) return 0
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (length === 0) return 0
    const along = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
    const offLine = (p: Vec2) => Math.abs((p.x - a.x) * along.z - (p.z - a.z) * along.x)
    const at = (p: Vec2) => (p.x - a.x) * along.x + (p.z - a.z) * along.z
    // Otherwise the widest column standing on the edge.
    const standing = columns.filter((c) => offLine(c.at) <= ON_LINE && at(c.at) >= -ON_LINE && at(c.at) <= length + ON_LINE)
    return standing.reduce((widest, c) => Math.max(widest, c.width / 2), 0)
  })
}

/** Half a plain wall: where a pitched roof's builders put every edge's wall faces until R2. */
const HALF_WALL = WALL_THICKNESS / 2

/** A pitched roof edge's wall faces: how far out of the drawn line its outer face lies, and how far in its inner one. */
export interface EdgeFace {
  outer: number
  inner: number
}

/**
 * Per edge of a pitched roof (SPEC R2 rule P2), the faces of the wall it is built on. An edge under a wall of the level
 * above keeps half a plain wall each way (checked first, as the flat rule does), so the roof never reaches further into
 * the room above than it did. Otherwise an edge held by walls (`holding`) takes the one whose outward face is furthest
 * out, and that wall's other face. Anything else (no wall, columns only, a wall no longer than its own thickness) keeps
 * half a plain wall: a pitched roof sits on walls, and the flat rule's `edgeSupports` never reaches its builders.
 */
export function pitchedEdgeFaces(doc: HouseDoc, roof: Pick<RoofShape, 'levelId' | 'nodes' | 'bulges'>): EdgeFace[] {
  const walls = wallsOnLevel(doc, roof.levelId)
  const above = levelAbove(doc, roof.levelId)
  const upstairs = above ? wallsOnLevel(doc, above.id).filter((w) => !walls.includes(w)) : []
  const count = roof.nodes.length
  const way = Math.sign(signedArea(roof.nodes)) || 1
  return roof.nodes.map((a, i) => {
    const b = roof.nodes[(i + 1) % count]
    const bulge = roof.bulges[i] ?? 0
    const plain = { outer: HALF_WALL, inner: HALF_WALL }
    if (covering(upstairs, a, b, bulge).length) return plain
    const under = holding(walls, a, b, bulge)
    if (!under.length) return plain
    const outward = { x: way * (b.z - a.z), z: -way * (b.x - a.x) }
    const inward = { x: -outward.x, z: -outward.z }
    const widest = under.reduce((best, w) => (faceToward(w, outward) > faceToward(best, outward) ? w : best))
    return { outer: faceToward(widest, outward), inner: faceToward(widest, inward) }
  })
}
