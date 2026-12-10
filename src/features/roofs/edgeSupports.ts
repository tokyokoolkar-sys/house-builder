// What holds up each edge of a flat roof, as the distance from the drawn line out to its outer face.
// A flat roof's overhang is measured from that face, so overhang 0 is flush with what is really
// there: a wall's outer face, a column's, or the drawn line itself when nothing stands under the edge.
// A terrace edge with a wall of the level above standing on it stops at the drawn line, inside that
// wall, so it never shows in the room behind.
import { signedArea } from '../../core/geometry'
import { wallsOnLevel } from '../../core/levels'
import type { HouseDoc, RoofShape, Vec2, Wall } from '../../core/types'
import { faceToward, wallReach } from '../../core/wallFaces'

/** closer than this to an edge's line, in metres, is on it */
const ON_LINE = 0.01
/** walls along an edge must cover at least this share of it to hold it up */
const COVERED = 0.5

const near = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z) <= ON_LINE

/** The walls standing along the edge from a to b, when they cover at least COVERED of it (curved: a wall on the same arc); else none. */
function walled(walls: readonly Wall[], a: Vec2, b: Vec2, bulge: number): Wall[] {
  if (bulge !== 0) {
    // A curved edge is held up by a wall on the same arc, drawn either way round.
    return walls.filter(
      (w) => (near(w.a, a) && near(w.b, b) && Math.abs(w.bulge - bulge) <= ON_LINE) || (near(w.a, b) && near(w.b, a) && Math.abs(w.bulge + bulge) <= ON_LINE),
    )
  }
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  if (length === 0) return []
  const along = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
  const offLine = (p: Vec2) => Math.abs((p.x - a.x) * along.z - (p.z - a.z) * along.x)
  const at = (p: Vec2) => (p.x - a.x) * along.x + (p.z - a.z) * along.z
  // The stretches of the edge that straight walls on its line stand along.
  const on = walls.filter((w) => w.bulge === 0 && offLine(w.a) <= ON_LINE && offLine(w.b) <= ON_LINE)
  const spans = on
    .map((w) => [Math.max(0, Math.min(at(w.a), at(w.b))), Math.min(length, Math.max(at(w.a), at(w.b))), w] as const)
    .filter(([from, to]) => to > from)
    .sort((p, q) => p[0] - q[0])
  let covered = 0
  let reached = 0
  for (const [from, to] of spans) {
    covered += Math.max(0, to - Math.max(from, reached))
    reached = Math.max(reached, to)
  }
  return covered >= COVERED * length ? spans.map(([, , w]) => w) : []
}

/** Per edge (edge i runs from node i to the next): its wall's outer face (v12: that wall's own), a column's half width, or 0. */
export function edgeSupports(doc: HouseDoc, roof: Pick<RoofShape, 'levelId' | 'nodes' | 'bulges'>): number[] {
  const walls = wallsOnLevel(doc, roof.levelId)
  const index = doc.levels.findIndex((level) => level.id === roof.levelId)
  const above = doc.levels[index + 1]
  // A tall wall rising through both levels holds the roof up; it does not stand on it.
  const upstairs = above ? wallsOnLevel(doc, above.id).filter((w) => !walls.includes(w)) : []
  const columns = Object.values(doc.columns).filter((column) => column.levelId === roof.levelId)
  const count = roof.nodes.length
  const way = Math.sign(signedArea(roof.nodes)) || 1
  return roof.nodes.map((a, i) => {
    const b = roof.nodes[(i + 1) % count]
    const bulge = roof.bulges[i] ?? 0
    if (walled(upstairs, a, b, bulge).length) return 0
    const under = walled(walls, a, b, bulge)
    if (under.length) {
      // The face out of the roof's outline (as slab.ts grows a ring); a curved wall by its farther face.
      const outward = { x: way * (b.z - a.z), z: -way * (b.x - a.x) }
      return Math.max(...under.map((w) => (bulge !== 0 ? wallReach(w) : faceToward(w, outward))))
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
