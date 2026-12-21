// v49 (DECISIONS v49 round 1 Q4): a wall's strip or canopy keeps what lies clear of the walls of its level, the piece
// along its face: one on a wall's inside face, deeper than the room, stops at the opposite wall, and its ends at the
// walls it meets. Pure.
import type { Polygon } from 'polygon-clipping'
import { distance, pointInPolygon } from '../../core/geometry'
import { wallTop, wallsOnLevel } from '../../core/levels'
import type { HouseDoc, Id, Vec2, Wall } from '../../core/types'
import { WALL_THICKNESS } from '../../core/constants'
import { footprintRing } from '../walls/footprintRing'
import { polyline } from '../walls/arc'
import { clipped } from './clip'
import { outlineArea, tidyOutline, type Outline } from './path'
import { tidyPoint } from './shapes'

/** square metres: a cut smaller than this is none */
const AREA = 1e-6
/** metres: a piece this near its face lies along it */
const TOUCH = 1e-4
/**
 * metres a wall is grown by before the band is cut by it: a wall end on the band's side line then cuts through, where
 * it could fall a hair inside and clip as a hole; under the micrometre parts are tidied to
 */
const GROWN = 1e-7
/** the face read at this many points per edge, besides its ends */
const FACE_READS = 16
/**
 * metres: a wall overlapping the band no further than this from its face cuts nothing (the band's sampled curve and the
 * wall's own sampled face differ by a millimetre or so)
 */
const SLIVER = 0.005

export type Box = [minX: number, minZ: number, maxX: number, maxZ: number]

/** results kept by what they were worked out from: a settle whose band and walls are as before clips nothing again */
const REMEMBERED = 512
const cuts = new Map<string, Outline[]>()
const trims = new Map<string, Outline[]>()

/**
 * What `make` gives for `key`, worked out once while it is among the last REMEMBERED asked for; a copy each time, so
 * a part made from it is its own.
 */
export function remembered<T>(cache: Map<string, T>, key: string, make: () => T): T {
  let value = cache.get(key)
  if (value === undefined) {
    value = make()
    if (cache.size >= REMEMBERED) cache.delete(cache.keys().next().value!)
  } else cache.delete(key)
  cache.set(key, value)
  return structuredClone(value)
}
interface Cover {
  ring: Vec2[]
  box: Box
}

const boxOf = (points: readonly Vec2[]): Box =>
  points.reduce<Box>((b, p) => [Math.min(b[0], p.x), Math.min(b[1], p.z), Math.max(b[2], p.x), Math.max(b[3], p.z)], [Infinity, Infinity, -Infinity, -Infinity])
const overlaps = (a: Box, b: Box) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > TOUCH && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > TOUCH

/**
 * A wall's box on the plan, from its centre line grown by its thickness, offset and bow (a bulge is the bow's height
 * off the chord), so a wall clear of a box is known without its footprint.
 */
export function wallBox(wall: Wall): Box {
  const grow = (wall.thickness ?? WALL_THICKNESS) / 2 + Math.abs(wall.offset ?? 0) + Math.abs(wall.bulge ?? 0)
  return [Math.min(wall.a.x, wall.b.x) - grow, Math.min(wall.a.z, wall.b.z) - grow, Math.max(wall.a.x, wall.b.x) + grow, Math.max(wall.a.z, wall.b.z) + grow]
}

/** The walls among `walls` whose box comes within `by` of `box` (touching counts). */
export const wallsNear = (walls: readonly Wall[], box: Box, by = 0): Wall[] =>
  walls.filter((wall) => {
    const w = wallBox(wall)
    return w[0] <= box[2] + by && w[2] >= box[0] - by && w[1] <= box[3] + by && w[3] >= box[1] - by
  })

interface Standing {
  box: Box
  ring: Vec2[]
}

const levelWalls = new WeakMap<HouseDoc, { walls: HouseDoc['walls']; levels: HouseDoc['levels']; byTop: Map<string, Standing[]> }>()

/**
 * A wall's footprint as it stands among the others: a straight wall's runs on half its thickness past each end it
 * shares with another wall (walls are split where they meet, so a joined end is another wall's end too), covering the
 * corner it makes there (joins.ts squares a corner of two; a mitre's tip past that is left out); a curved one's alone.
 */
function standingRing(wall: Wall, joined: (p: Vec2) => boolean): Vec2[] {
  const length = distance(wall.a, wall.b)
  if ((wall.bulge ?? 0) !== 0 || length === 0) return footprintRing(wall)
  const half = (wall.thickness ?? WALL_THICKNESS) / 2
  const [ux, uz] = [(wall.b.x - wall.a.x) / length, (wall.b.z - wall.a.z) / length]
  const [ra, rb] = [joined(wall.a) ? half : 0, joined(wall.b) ? half : 0]
  return footprintRing({ ...wall, a: { x: wall.a.x - ux * ra, z: wall.a.z - uz * ra }, b: { x: wall.b.x + ux * rb, z: wall.b.z + uz * rb } })
}

/** The walls of a level standing at least `top` high (0: every wall), their boxes and footprints: once per house. */
function standing(doc: HouseDoc, levelId: Id, top: number): Standing[] {
  let entry = levelWalls.get(doc)
  if (!entry || entry.walls !== doc.walls || entry.levels !== doc.levels) levelWalls.set(doc, (entry = { walls: doc.walls, levels: doc.levels, byTop: new Map() }))
  const key = `${levelId}@${top}`
  let walls = entry.byTop.get(key)
  if (!walls) {
    const level = wallsOnLevel(doc, levelId)
    const ends = new Map<string, number>()
    const at = (p: Vec2) => `${Math.round(p.x * 1e4)},${Math.round(p.z * 1e4)}`
    for (const wall of level) for (const p of [wall.a, wall.b]) ends.set(at(p), (ends.get(at(p)) ?? 0) + 1)
    walls = level
      .filter((wall: Wall) => top === 0 || wallTop(doc, wall) >= top - 1e-6)
      .map((wall) => {
        const ring = standingRing(wall, (p) => (ends.get(at(p)) ?? 0) > 1)
        return { box: boxOf(ring), ring }
      })
    entry.byTop.set(key, walls)
  }
  return walls
}

/** The footprints of the walls of a level standing at least `top` high (0: every wall) whose box overlaps `box`. */
function coversOf(doc: HouseDoc, levelId: Id, top: number, box: Box): Cover[] {
  return standing(doc, levelId, top).filter(({ box: w }) => w[0] <= box[2] && w[2] >= box[0] && w[1] <= box[3] && w[3] >= box[1])
}

const edgesOf = (outline: Outline, closed: boolean) =>
  outline.bulges.slice(0, closed ? outline.nodes.length : outline.nodes.length - 1).map((bulge, i) => ({ a: outline.nodes[i], b: outline.nodes[(i + 1) % outline.nodes.length], bulge }))

function toSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const length2 = dx * dx + dz * dz
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / length2))
  return distance(p, { x: a.x + t * dx, z: a.z + t * dz })
}
const toRing = (p: Vec2, ring: readonly Vec2[]): number => Math.min(...ring.map((a, i) => toSegment(p, a, ring[(i + 1) % ring.length])))

/** Whether two segments cross at a point inside both (not at an end, not along one another); where, if so. */
function crossing(a: Vec2, b: Vec2, c: Vec2, d: Vec2): Vec2 | null {
  const r = { x: b.x - a.x, z: b.z - a.z }
  const s = { x: d.x - c.x, z: d.z - c.z }
  const den = r.x * s.z - r.z * s.x
  if (Math.abs(den) < 1e-12) return null
  const t = ((c.x - a.x) * s.z - (c.z - a.z) * s.x) / den
  const u = ((c.x - a.x) * r.z - (c.z - a.z) * r.x) / den
  const inside = (v: number) => v > 1e-9 && v < 1 - 1e-9
  return inside(t) && inside(u) ? { x: a.x + t * r.x, z: a.z + t * r.z } : null
}

/** A ring with every corner moved `by` out along the bisector of its two edges' outward normals. */
function grown(ring: readonly Vec2[], by: number): Vec2[] {
  const turn = Math.sign(outlineArea({ nodes: [...ring], bulges: ring.map(() => 0) })) || 1
  const outward = (a: Vec2, b: Vec2) => {
    const length = distance(a, b) || 1
    return { x: ((b.z - a.z) / length) * turn, z: (-(b.x - a.x) / length) * turn }
  }
  return ring.map((p, i) => {
    const [n1, n2] = [outward(ring[(i + ring.length - 1) % ring.length], p), outward(p, ring[(i + 1) % ring.length])]
    const m = { x: n1.x + n2.x, z: n1.z + n2.z }
    const length = Math.hypot(m.x, m.z) || 1
    return { x: p.x + (m.x / length) * by, z: p.z + (m.z / length) * by }
  })
}

/** Each edge's middle, a centimetre into the ring (none where that point falls outside it). */
function insideEdges(ring: readonly Vec2[]): Vec2[] {
  const turn = Math.sign(outlineArea({ nodes: [...ring], bulges: ring.map(() => 0) }))
  return ring
    .map((p, i) => {
      const q = ring[(i + 1) % ring.length]
      const length = distance(p, q) || 1
      // Inward is to the left of an anticlockwise ring (outlineArea > 0), as path.ts reads a winding.
      const [nx, nz] = [(-(q.z - p.z) / length) * turn, ((q.x - p.x) / length) * turn]
      return { x: (p.x + q.x) / 2 + nx * 2 * SLIVER, z: (p.z + q.z) / 2 + nz * 2 * SLIVER }
    })
    .filter((p) => pointInPolygon(p, ring))
}

/**
 * Whether two rings overlap somewhere `far` holds: a corner of one, or a point just inside one of its edges, well
 * inside the other (more than SLIVER from its edge), or their edges crossing there (anywhere, `anyCrossing`). The
 * corners of an overlap are corners of each ring inside the other and points their edges cross at; the points inside
 * the edges find an overlap whose corners all lie on the other ring's edges (a wall as wide as the band, two rings on
 * one another).
 */
function meetsBeyond(a: readonly Vec2[], b: readonly Vec2[], far: (p: Vec2) => boolean, anyCrossing = false): boolean {
  const deepIn = (p: Vec2, ring: readonly Vec2[]) => pointInPolygon(p, ring) && toRing(p, ring) > SLIVER && far(p)
  if ([...a, ...insideEdges(a)].some((p) => deepIn(p, b))) return true
  if ([...b, ...insideEdges(b)].some((p) => deepIn(p, a))) return true
  return a.some((p, i) => {
    const q = a[(i + 1) % a.length]
    return b.some((c, j) => {
      const at = crossing(p, q, c, b[(j + 1) % b.length])
      return at !== null && (anyCrossing || far(at))
    })
  })
}

/** Points along an open line: each edge's ends and FACE_READS between, curves at their own points. */
function facePoints(face: Outline): Vec2[] {
  return edgesOf(face, false).flatMap(({ a, b, bulge }) => {
    const along = polyline({ a, b, bulge })
    return along.slice(0, -1).flatMap((p, i) => {
      const q = along[i + 1]
      return Array.from({ length: FACE_READS }, (_, k) => ({ x: p.x + ((q.x - p.x) * k) / FACE_READS, z: p.z + ((q.z - p.z) * k) / FACE_READS }))
    }).concat([{ ...b }])
  })
}

/**
 * The band (a closed outline whose first edges are `face`) less the footprints of the level's walls standing at least
 * `top` high (0: every wall): the band itself when no wall overlaps it, else each piece of what is left that lies along
 * the face, its curves sampled, its first edge on the face where one lies there (a shed's high edge), turned as the band.
 */
export function clearOfWalls(doc: HouseDoc, levelId: Id, band: Outline, face: Outline, top = 0): Outline[] {
  const ring = edgesOf(band, true).flatMap((edge) => polyline(edge).slice(0, -1))
  const box = boxOf(ring)
  const chords = edgesOf(face, false).flatMap((edge, i) => polyline(edge).slice(i === 0 ? 0 : 1))
  const far = (p: Vec2) => chords.every((q, i) => i === 0 || toSegment(p, chords[i - 1], q) > SLIVER)
  const met = coversOf(doc, levelId, top, box).filter((cover) => overlaps(cover.box, box) && meetsBeyond(ring, cover.ring, far))
  if (met.length === 0) return [band]
  return remembered(cuts, JSON.stringify([band, face, met.map((cover) => cover.ring)]), () => {
    // polygon-clipping can fail on a band that narrows to a point (a strip inside a curve tighter than its width): kept whole.
    try {
      return cutBand(ring, met, band, face)
    } catch {
      return [band]
    }
  })
}

function cutBand(ring: Vec2[], met: readonly Cover[], band: Outline, face: Outline): Outline[] {
  const pair = (p: Vec2): [number, number] => [p.x, p.z]
  const left = clipped('difference', [ring.map(pair)], ...met.map((cover): Polygon => [grown(cover.ring, GROWN).map(pair)]))
  const area = ringArea
  const leftArea = left.reduce((s, polygon) => s + area(polygon[0]) - polygon.slice(1).reduce((h, hole) => h + area(hole), 0), 0)
  if (Math.abs(leftArea - area(ring.map(pair))) < AREA) return [band]
  const along = facePoints(face)
  const turn = Math.sign(outlineArea(band))
  return left.flatMap((polygon) => {
    const outer = withoutRepeats(polygon[0].slice(0, -1).map(([x, z]) => tidyPoint({ x, z })))
    if (outer.length < 3 || area(polygon[0]) < AREA || !along.some((p) => toRing(p, outer) < TOUCH)) return []
    let nodes = Math.sign(outlineArea({ nodes: outer, bulges: outer.map(() => 0) })) === turn ? outer : [...outer].reverse()
    const onFace = (p: Vec2) => along.some((q, i) => i > 0 && toSegment(p, along[i - 1], q) < TOUCH)
    const first = nodes.findIndex((p, i) => onFace(p) && onFace(nodes[(i + 1) % nodes.length]))
    if (first > 0) nodes = [...nodes.slice(first), ...nodes.slice(0, first)]
    return [tidyOutline({ nodes, bulges: nodes.map(() => 0) })]
  })
}

/**
 * Pieces drawn one after another, each less what the earlier ones cover (round 3 Q5: a run that folds onto itself is
 * trimmed where it overlaps): a loop's two halves that both fill a room come out as one. A piece nothing earlier
 * overlaps is kept as it is, curves and all; one left with nothing goes.
 */
export function withoutOverlap(pieces: readonly Outline[]): Outline[] {
  if (pieces.length < 2) return [...pieces]
  return remembered(trims, JSON.stringify(pieces), () => {
    try {
      return trimmedPieces(pieces)
    } catch {
      return [...pieces]
    }
  })
}

function trimmedPieces(pieces: readonly Outline[]): Outline[] {
  const kept: { outline: Outline; ring: [number, number][] }[] = []
  for (const outline of pieces) {
    const ring = edgesOf(outline, true).flatMap((edge) => polyline(edge).slice(0, -1)).map((p): [number, number] => [p.x, p.z])
    const earlier = kept.filter((k) => overlapping(k.ring, ring))
    if (earlier.length === 0) {
      kept.push({ outline, ring })
      continue
    }
    const turn = Math.sign(outlineArea(outline))
    for (const polygon of clipped('difference', [ring], ...earlier.map((k): Polygon => [k.ring]))) {
      if (ringArea(polygon[0]) < AREA) continue
      const outer = withoutRepeats(polygon[0].slice(0, -1).map(([x, z]) => tidyPoint({ x, z })))
      if (outer.length < 3) continue
      const nodes = Math.sign(outlineArea({ nodes: outer, bulges: outer.map(() => 0) })) === turn ? outer : [...outer].reverse()
      kept.push({ outline: tidyOutline({ nodes, bulges: nodes.map(() => 0) }), ring: polygon[0].slice(0, -1) })
    }
  }
  return kept.map((k) => k.outline)
}

/** The ring without a point equal to the one before it (rounding can land two corners on one point). */
function withoutRepeats(points: Vec2[]): Vec2[] {
  const kept = points.filter((p, i) => i === 0 || p.x !== points[i - 1].x || p.z !== points[i - 1].z)
  while (kept.length > 1 && kept[0].x === kept[kept.length - 1].x && kept[0].z === kept[kept.length - 1].z) kept.pop()
  return kept
}

function ringArea(ring: readonly (readonly [number, number])[]): number {
  return Math.abs(ring.reduce((s, [x, z], i) => s + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * z, 0)) / 2
}

/** Whether two rings overlap by more than touching (meetsBeyond, anywhere). */
function overlapping(a: readonly [number, number][], b: readonly [number, number][]): boolean {
  const [pa, pb] = [a, b].map((ring) => ring.map(([x, z]): Vec2 => ({ x, z })))
  return meetsBeyond(pa, pb, () => true, true)
}
