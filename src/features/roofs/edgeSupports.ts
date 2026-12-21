// What holds up each edge of a flat roof, as the distance from the drawn line out to its outer face.
// A flat roof's overhang is measured from that face, so overhang 0 is flush with what is really
// there: a wall's outer face, a column's, or the drawn line itself when nothing stands under the edge.
// A terrace edge with a wall of the level above standing on it stops at the drawn line, inside that
// wall, so it never shows in the room behind.
import { signedArea } from '../../core/geometry'
import { levelAbove, levelHeight, wallsAbove, wallsOnLevel, wallTop } from '../../core/levels'
import type { HouseDoc, RoofShape, Vec2, Wall } from '../../core/types'
import { isRoofPost } from './ownPosts'
import { WALL_THICKNESS } from '../../core/constants'
import { faceToward, wallSides, wallThickness } from '../../core/wallFaces'
import { freeEndReach, freeEnds } from '../walls/freeEnds'
import { wallJoins, type HalfPlane, type WallEnd } from '../walls/joins'
import { asOneLevel } from '../walls/wallShape'
import { footprintRing } from '../walls/footprintRing'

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

/** a wall whose top is this close under its level's height reaches the roof on it */
const REACHES = 0.01

/**
 * Per edge (edge i runs from node i to the next): its wall's outer face (v12: that wall's own), a column's half width, or 0.
 * v48: never a post that follows a roof (ownPosts), which stands where a roof's edge puts it.
 */
export function edgeSupports(doc: HouseDoc, roof: Pick<RoofShape, 'levelId' | 'nodes' | 'bulges'>): number[] {
  const walls = wallsOnLevel(doc, roof.levelId)
  const above = levelAbove(doc, roof.levelId)
  // A tall wall rising through both levels holds the roof up; it does not stand on it.
  const upstairs = above ? wallsOnLevel(doc, above.id).filter((w) => !walls.includes(w)) : []
  const columns = Object.values(doc.columns).filter((column) => column.levelId === roof.levelId && !isRoofPost(doc, column))
  const count = roof.nodes.length
  const way = Math.sign(signedArea(roof.nodes)) || 1
  // A low wall stops under the roof: its ends are not the roof's to cover.
  const ends = freeEnds(doc, walls.filter((wall) => wallTop(doc, wall) >= levelHeight(doc, roof.levelId) - REACHES))
  return roof.nodes.map((a, i) => {
    const b = roof.nodes[(i + 1) % count]
    const bulge = roof.bulges[i] ?? 0
    if (covering(upstairs, a, b, bulge).length) return 0
    const under = holding(walls, a, b, bulge)
    // The face out of the roof's outline (as slab.ts grows a ring), straight or curved.
    const outward = { x: way * (b.z - a.z), z: -way * (b.x - a.x) }
    if (under.length) return Math.max(...under.map((w) => faceToward(w, outward)))
    if (bulge !== 0) return 0
    // v42 (SPEC v42 rule F2): an edge through a free wall end at its corner reaches that end's face (F6).
    const end = freeEndReach(ends, a, b, outward)
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (length === 0) return 0
    const along = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
    const offLine = (p: Vec2) => Math.abs((p.x - a.x) * along.z - (p.z - a.z) * along.x)
    const at = (p: Vec2) => (p.x - a.x) * along.x + (p.z - a.z) * along.z
    // Otherwise the widest column standing on the edge.
    const standing = columns.filter((c) => offLine(c.at) <= ON_LINE && at(c.at) >= -ON_LINE && at(c.at) <= length + ON_LINE)
    return standing.reduce((widest, c) => Math.max(widest, c.width / 2), end)
  })
}

/** R3 corners: a wall's corner piece is read this many of its thicknesses along it from the junction (its mitre is cut at 2) */
const CORNER_ZONE = 2

/** The part of a convex outline inside the half plane nx·x + nz·z >= min. */
function clipTo(outline: Vec2[], { nx, nz, min }: HalfPlane): Vec2[] {
  const depth = (p: Vec2) => nx * p.x + nz * p.z - min
  const kept: Vec2[] = []
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length]
    const [dp, dq] = [depth(p), depth(q)]
    if (dp >= 0) kept.push(p)
    if ((dp >= 0) !== (dq >= 0)) {
      const t = dp / (dp - dq)
      kept.push({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t })
    }
  })
  return kept
}

/**
 * The corners of a straight wall's footprint at its end `end`, as the wall pieces are cut there (joins.ts, wallPrisms):
 * the stretch past the end cut by the join's `past` planes, and the wall's first CORNER_ZONE thicknesses cut by its
 * `planes`. A crowded junction's `unions` (walls butting against those running through) only take more away, so they
 * are left out: the corner read is never smaller than the one drawn.
 */
function cornerOfWall(wall: Wall, end: 0 | 1, cut: WallEnd): Vec2[] {
  const length = Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z)
  if (length === 0) return []
  const reach = typeof cut === 'number' ? Math.max(0, cut) : cut.reach
  const past = typeof cut === 'number' ? [] : cut.past
  const planes = typeof cut === 'number' ? [] : cut.planes
  return [...(reach > 0 ? wallPiece(wall, end, -reach, 0, past) : []), ...wallPiece(wall, end, 0, Math.min(length, CORNER_ZONE * wallThickness(wall)), planes)]
}

/** The stretch t0..t1 metres in from a straight wall's end `end` (negative: past it), full thickness, cut by `planes`. */
function wallPiece(wall: Wall, end: 0 | 1, t0: number, t1: number, planes: readonly HalfPlane[]): Vec2[] {
  const [from, to] = end === 0 ? [wall.a, wall.b] : [wall.b, wall.a]
  const length = Math.hypot(to.x - from.x, to.z - from.z)
  const out = { x: (to.x - from.x) / length, z: (to.z - from.z) / length }
  // The left of a→b, whichever end the wall leaves from.
  const ab = end === 0 ? out : { x: -out.x, z: -out.z }
  const left = { x: ab.z, z: -ab.x }
  const sides = wallSides(wall)
  const section = (t: number): [Vec2, Vec2] => {
    const c = { x: from.x + out.x * t, z: from.z + out.z * t }
    return [
      { x: c.x + left.x * sides.left, z: c.z + left.z * sides.left },
      { x: c.x - left.x * sides.right, z: c.z - left.z * sides.right },
    ]
  }
  const [l0, r0] = section(t0)
  const [l1, r1] = section(t1)
  return planes.reduce((outline, plane) => (outline.length ? clipTo(outline, plane) : outline), [l0, l1, r1, r0])
}

/**
 * v46 (SPEC v46 rule 19): the walls on the plan as they are built: each one's footprint, and at each end where it meets
 * another the piece the join adds past that end (a corner's outer square, a mitre's point), cut as joins.ts cuts it.
 * A curved wall's footprint alone. What must stay covered or stay clear of a rounded corner.
 */
export function joinedFootprints(walls: readonly Wall[]): Vec2[][] {
  if (!walls.length) return []
  const joins = wallJoins(asOneLevel(walls))
  return walls.flatMap((wall) => builtFootprint(wall, joins))
}

type Joins = ReadonlyMap<string, readonly [WallEnd, WallEnd]>

/** One wall as built among `joins`: its footprint, and at each end a join reaches past, the piece it adds there. */
function builtFootprint(wall: Wall, joins: Joins): Vec2[][] {
  return [footprintRing(wall), ...([0, 1] as const).flatMap((end) => pastEnd(wall, end, joins))]
}

/** The piece a join adds past a straight wall's end `end` (a corner's outer square, a mitre's point): one convex ring, or none. */
function pastEnd(wall: Wall, end: 0 | 1, joins: Joins): Vec2[][] {
  if (wall.bulge !== 0 || Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z) === 0) return []
  const cut = joins.get(wall.id)?.[end]
  const reach = cut === undefined ? 0 : typeof cut === 'number' ? Math.max(0, cut) : cut.reach
  if (cut === undefined || reach <= 0) return []
  const piece = wallPiece(wall, end, -reach, 0, typeof cut === 'number' ? [] : cut.past)
  return piece.length >= 3 ? [piece] : []
}

/**
 * v49: a taller wall an edge stops at, as built among the walls of its level (`joins`): its footprint, what its joins
 * add past its ends, and what the walls meeting it end to end add past theirs there (the corner square a join gives
 * the other wall).
 */
function tallerAsBuilt(wall: Wall, level: readonly Wall[], joins: Joins): Vec2[][] {
  const meeting = level.filter((other) => other !== wall).flatMap((other) => ([0, 1] as const).filter((end) => [wall.a, wall.b].some((p) => near(end === 0 ? other.a : other.b, p))).flatMap((end) => pastEnd(other, end, joins)))
  return [...builtFootprint(wall, joins), ...meeting]
}

/**
 * R3 corners: per node of a flat roof, the corners of the walls' joined corner there, when both edges at the node stand
 * on walls (straight edges, held as edgeSupports holds them, not under a wall of the level above) and the corner is
 * convex and sharper than a right angle (no other corner is bevelled short of its walls). The walls are those holding
 * the two edges with an end at the node, cut as wallJoins cuts them among every wall of the level. Null for every other node; none at all when no node has such a corner, so
 * a roof without one is built exactly as before.
 */
export function flatCornerWalls(doc: HouseDoc, roof: Pick<RoofShape, 'levelId' | 'nodes' | 'bulges'>): (Vec2[] | null)[] | undefined {
  const count = roof.nodes.length
  if (count < 3) return undefined
  const walls = wallsOnLevel(doc, roof.levelId)
  if (walls.length === 0) return undefined
  const above = levelAbove(doc, roof.levelId)
  const upstairs = above ? wallsOnLevel(doc, above.id).filter((w) => !walls.includes(w)) : []
  const unit = (a: Vec2, b: Vec2) => {
    const length = Math.hypot(b.x - a.x, b.z - a.z) || 1
    return { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
  }
  // Per edge, the walls that hold it up (none for a curved edge or one under an upstairs wall).
  const holders = roof.nodes.map((a, i) => {
    const b = roof.nodes[(i + 1) % count]
    if ((roof.bulges[i] ?? 0) !== 0 || covering(upstairs, a, b, 0).length) return []
    return holding(walls, a, b, 0)
  })
  const way = Math.sign(signedArea(roof.nodes)) || 1
  const sharp = roof.nodes.map((p, k) => {
    const before = (k - 1 + count) % count
    if (!holders[before].length || !holders[k].length) return false
    const back = unit(p, roof.nodes[before])
    const on = unit(p, roof.nodes[(k + 1) % count])
    // Convex: the outline turns the way it winds there (a reflex corner, a notch's point, is never bevelled short).
    const convex = (-back.x * on.z + back.z * on.x) * way > 0
    // The two edges leave the node less than a right angle apart.
    return convex && back.x * on.x + back.z * on.z > 0
  })
  if (!sharp.some(Boolean)) return undefined
  // Only now, with a sharp walled corner to read: the joins of every wall of the level.
  const joins = wallJoins(asOneLevel(walls))
  const corners = roof.nodes.map((p, k) => {
    if (!sharp[k]) return null
    // Only the walls holding the corner's two edges: a third wall ending there (a garden wall leaving the tip) is not
    // the corner the roof covers.
    const own = new Set([...holders[(k - 1 + count) % count], ...holders[k]])
    const points = [...own].flatMap((wall) => {
      if (wall.bulge !== 0) return []
      const end = near(wall.a, p) ? 0 : near(wall.b, p) ? 1 : null
      const cut = end === null ? undefined : joins.get(wall.id)?.[end]
      return end === null || cut === undefined ? [] : cornerOfWall(wall, end, cut)
    })
    return points.length ? points : null
  })
  return corners.some(Boolean) ? corners : undefined
}

/** Half a plain wall: where a pitched roof's builders put every edge's wall faces until R2. */
const HALF_WALL = WALL_THICKNESS / 2

/** A pitched roof edge's wall faces: how far out of the drawn line its outer face lies, and how far in its inner one. */
export interface EdgeFace {
  outer: number
  inner: number
  /**
   * v49 (round 2 Q5): the edge stands along a taller wall, a wall of the level above: its eave stops this far out of
   * the drawn line (inward when negative), at that wall's face toward the roof, whatever its overhang (asBuilt).
   */
  stop?: number
  /**
   * v49: with `stop`, the taller walls along the edge as built: each one's footprint and the pieces its joins add past
   * its ends, convex rings on the plan. Nothing of the roof stands inside them, wherever they run (stopBands).
   */
  walls?: readonly (readonly Vec2[])[]
}

/**
 * v49 (round 2 Q5): a gable as built: an edge along a taller wall reaches to that wall's face and no further, whatever
 * its overhang. Only where the roof ends moves; its slopes stay on the planes they rise on. A gable's slopes are worked
 * out on its frame, not as faces, so this is how it stops; every other style keeps its eaves and is cut back to the face
 * (stopBands). Exact on a gable's rectangle; off it (a point dragged) the frame's ends are not on the drawn edges and the
 * stop is that far out. A cone has no straight edge to stop.
 */
export function asBuilt<T extends Pick<RoofShape, 'overhangs' | 'style'>>(roof: T, faces?: readonly EdgeFace[]): T {
  if (roof.style !== 'gable') return roof
  if (!faces?.some((face) => face.stop !== undefined)) return roof
  return { ...roof, overhangs: roof.overhangs.map((overhang, i) => (faces[i]?.stop === undefined ? overhang : faces[i].stop! - HALF_WALL)) }
}

/** an edge stops at a taller wall only when that wall leaves no more than this of it bare (m): the whole edge */
const BARE = ON_LINE

/**
 * v49 (round 2 Q5): per edge of a pitched roof, the taller walls (wallsAbove) standing along the whole of it, straight
 * edges only; none on an edge they leave any of bare, or a curved one. Where the roof stops (EdgeFace.stop), and the
 * walls that take an end piece standing along it (raisedRuns).
 */
export function tallerAlong(doc: HouseDoc, roof: Pick<RoofShape, 'levelId' | 'nodes' | 'bulges'>): Wall[][] {
  const taller = wallsAbove(doc, roof.levelId)
  const count = roof.nodes.length
  return roof.nodes.map((a, i) => {
    if ((roof.bulges[i] ?? 0) !== 0 || taller.length === 0) return []
    const { length, stretches } = stretchesOn(taller, a, roof.nodes[(i + 1) % count])
    let [covered, reached] = [0, 0]
    for (const { from, to } of stretches) {
      covered += Math.max(0, to - Math.max(from, reached))
      reached = Math.max(reached, to)
    }
    return length > 0 && covered >= length - BARE ? stretches.map(({ wall }) => wall) : []
  })
}

/** Where an edge from a to b along `walls` stops (EdgeFace.stop): the face of them furthest in, toward the roof. */
function stopAt(walls: readonly Wall[], a: Vec2, b: Vec2, way: number): number {
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  const out = { x: (way * (b.z - a.z)) / length, z: (-way * (b.x - a.x)) / length }
  const inward = { x: -out.x, z: -out.z }
  const offset = (wall: Wall) => ((wall.a.x + wall.b.x) / 2 - a.x) * out.x + ((wall.a.z + wall.b.z) / 2 - a.z) * out.z
  return Math.min(...walls.map((wall) => offset(wall) - faceToward(wall, inward)))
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
  const along = tallerAlong(doc, roof)
  // Only with an edge to stop: the joins of the level above, for how far each of its walls reaches past its ends.
  const level = along.some((taller) => taller.length) ? wallsAbove(doc, roof.levelId) : []
  const joins = level.length ? wallJoins(asOneLevel(level)) : new Map<string, [WallEnd, WallEnd]>()
  const count = roof.nodes.length
  const way = Math.sign(signedArea(roof.nodes)) || 1
  return roof.nodes.map((a, i) => {
    const b = roof.nodes[(i + 1) % count]
    const bulge = roof.bulges[i] ?? 0
    const plain = { outer: HALF_WALL, inner: HALF_WALL }
    // v49: an edge with taller walls along the whole of it stops at their face; one they cover half of or more keeps
    // half a plain wall, as before.
    if (along[i].length) return { ...plain, stop: stopAt(along[i], a, b, way), walls: along[i].flatMap((wall) => tallerAsBuilt(wall, level, joins)) }
    if (covering(upstairs, a, b, bulge).length) return plain
    const under = holding(walls, a, b, bulge)
    if (!under.length) return plain
    const outward = { x: way * (b.z - a.z), z: -way * (b.x - a.x) }
    const inward = { x: -outward.x, z: -outward.z }
    const widest = under.reduce((best, w) => (faceToward(w, outward) > faceToward(best, outward) ? w : best))
    return { outer: faceToward(widest, outward), inner: faceToward(widest, inward) }
  })
}
