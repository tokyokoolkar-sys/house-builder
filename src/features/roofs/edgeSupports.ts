// What holds up each edge of a flat roof, as the distance from the drawn line out to its outer face.
// A flat roof's overhang is measured from that face, so overhang 0 is flush with what is really
// there: a wall's outer face, a column's, or the drawn line itself when nothing stands under the edge.
// A terrace edge with a wall of the level above standing on it stops at the drawn line, inside that
// wall, so it never shows in the room behind.
import { WALL_THICKNESS } from '../../core/constants'
import { wallsOnLevel } from '../../core/levels'
import type { HouseDoc, RoofShape, Vec2, Wall } from '../../core/types'

/** closer than this to an edge's line, in metres, is on it */
const ON_LINE = 0.01
/** walls along an edge must cover at least this share of it to hold it up */
const COVERED = 0.5

const near = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z) <= ON_LINE

/** True when the walls cover at least COVERED of the edge from a to b (curved: a wall on the same arc). */
function walled(walls: readonly Wall[], a: Vec2, b: Vec2, bulge: number): boolean {
  if (bulge !== 0) {
    // A curved edge is held up by a wall on the same arc, drawn either way round.
    return walls.some(
      (w) => (near(w.a, a) && near(w.b, b) && Math.abs(w.bulge - bulge) <= ON_LINE) || (near(w.a, b) && near(w.b, a) && Math.abs(w.bulge + bulge) <= ON_LINE),
    )
  }
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  if (length === 0) return false
  const along = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
  const offLine = (p: Vec2) => Math.abs((p.x - a.x) * along.z - (p.z - a.z) * along.x)
  const at = (p: Vec2) => (p.x - a.x) * along.x + (p.z - a.z) * along.z
  // The stretches of the edge that straight walls on its line stand along.
  const spans = walls
    .filter((w) => w.bulge === 0 && offLine(w.a) <= ON_LINE && offLine(w.b) <= ON_LINE)
    .map((w) => [Math.max(0, Math.min(at(w.a), at(w.b))), Math.min(length, Math.max(at(w.a), at(w.b)))] as const)
    .filter(([from, to]) => to > from)
    .sort((p, q) => p[0] - q[0])
  let covered = 0
  let reached = 0
  for (const [from, to] of spans) {
    covered += Math.max(0, to - Math.max(from, reached))
    reached = Math.max(reached, to)
  }
  return covered >= COVERED * length
}

/** Per edge (edge i runs from node i to the next): WALL_THICKNESS / 2, a column's half width, or 0. */
export function edgeSupports(doc: HouseDoc, roof: Pick<RoofShape, 'levelId' | 'nodes' | 'bulges'>): number[] {
  const walls = wallsOnLevel(doc, roof.levelId)
  const index = doc.levels.findIndex((level) => level.id === roof.levelId)
  const above = doc.levels[index + 1]
  // A tall wall rising through both levels holds the roof up; it does not stand on it.
  const upstairs = above ? wallsOnLevel(doc, above.id).filter((w) => !walls.includes(w)) : []
  const columns = Object.values(doc.columns).filter((column) => column.levelId === roof.levelId)
  const count = roof.nodes.length
  return roof.nodes.map((a, i) => {
    const b = roof.nodes[(i + 1) % count]
    const bulge = roof.bulges[i] ?? 0
    if (walled(upstairs, a, b, bulge)) return 0
    if (walled(walls, a, b, bulge)) return WALL_THICKNESS / 2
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
