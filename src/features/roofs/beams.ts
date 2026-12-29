// The beams under a pitched roof's underside (SPEC v17 rule 6): rafters down each slope and a ridge beam on a gable.
// Each beam is a centre line; its top is just under the roof's underside, read off roofSurfaces, so it follows the
// roof's own numbers. Pure.
import { WALL_THICKNESS } from '../../core/constants'
import { levelTop } from '../../core/levels'
import { pointInPolygon, signedArea } from '../../core/geometry'
import type { HouseDoc, RoofShape, Step3, Vec2 } from '../../core/types'
import type { EdgeFace } from './edgeSupports'
import { pitchedEdgeFaces } from './pitchedFaces'
import { effectiveOuters, faceOutline } from './outline'
import { bandCover, stopBands, type StopBand } from './stopBands'
import { gableFrame, gableOverhangs } from './geometry'
import { asBuilt, builtFaces, drawnStyle, gableProfile } from './roofGeometry'
import { roofSurfaces, type RoofSurface } from './surface'
import { dormerFootprints } from './dormers'
import { BEAM_STYLES } from './roofCeiling'

/** One beam: its centre line's two ends in metres (x, up, z), and its width (size); its depth is twice that. */
export interface Beam {
  a: Step3
  b: Step3
  size: number
}

const EPS = 1e-4
/** half a plain wall: an edge's outer face with no wall under it */
const HALF_WALL = WALL_THICKNESS / 2
/** m: the ridge beam ends this far behind the gable wall's outer face, which would flicker with its end */
const BEHIND_FACE = 0.01

/** Beam centres for the roof's beams, or none: no beams without them, under a flat ceiling, or on another style. */
export function beamsOf(doc: HouseDoc, drawnRoof: RoofShape): Beam[] {
  const set = drawnRoof.beams
  if (!set || drawnRoof.ceiling === 'flat' || !BEAM_STYLES.includes(drawnRoof.style)) return []
  // R2: the roof is built on the faces of the walls under it (SPEC R2 rule P1), and so are its ridge and valley; on
  // its drawn outline when those faces cannot carry it (P8).
  // v49: a roof drawn flat (a gable off its four points) is a slab, and stops at no taller wall.
  const edges = pitchedEdgeFaces(doc, drawnRoof).map((face) => (drawnStyle(drawnRoof) === 'flat' ? { outer: face.outer, inner: face.inner } : face))
  const roof = asBuilt(drawnRoof, edges)
  const faces = builtFaces(roof, edges)
  // A beam stops at a dormer's footprint: what is inside it is the dormer's, not the roof's.
  const footprints = dormerFootprints(roof, faces)
  // v49: a rafter runs to the face of a taller wall an edge stops at (EdgeFace.stop): no eave there to step in from.
  const held = { ...roof, overhangs: roof.overhangs.map((overhang, i) => (edges[i]?.stop === undefined ? overhang : 0)) }
  // v51 (SPEC v51 rule 14): the bands past the faces of the taller walls the edges stop at.
  const taken = stopBands(roof.nodes, drawnRoof.overhangs, edges)
  const outers = effectiveOuters(roof.nodes, faces) ?? roof.nodes.map(() => HALF_WALL)
  const rafters = rafterBeams(roofSurfaces(doc, roof), held, set.spacing, set.size, footprints, taken, outers, faces)
  if (roof.style !== 'gable') return rafters
  // v56: the ridge beam runs from wall to wall, whatever the overhangs: to just behind the outer face of the wall under each
  // end, or to the face of a taller wall the end stops at (v49), which lies `stop` out from the drawn edge. The frame ends as
  // far out as that wall is thicker than a plain one. Of a roof drawn flat, which has no such ends, it stays under the slab.
  const flat = drawnStyle(roof) === 'flat'
  const insets = drawnRoof.overhangs.map((overhang, i) => {
    const stop = edges[i]?.stop
    return stop !== undefined ? outers[i] - HALF_WALL - stop : flat ? overhang : BEHIND_FACE - HALF_WALL
  })
  return [...rafters, ...ridgeBeams(doc, roof, insets, set.size, [...footprints, ...taken], faces)]
}

/** The shortest piece of a beam left after a dormer or a taller wall takes some of it (metres): shorter is dropped (SPEC v17 rule 12). */
export const MIN_BEAM_PIECE = 0.2

/**
 * The parts of the plan segment a-b outside every footprint, in order from a. A segment that meets no footprint is
 * kept whole; a piece shorter than MIN_BEAM_PIECE is dropped only where a footprint cut the segment.
 */
export function piecesOutside(a: Vec2, b: Vec2, footprints: readonly (readonly Vec2[])[]): [Vec2, Vec2][] {
  const ts = [0, 1]
  for (const polygon of footprints) {
    polygon.forEach((c, i) => {
      const t = segmentCrossing(a, b, c, polygon[(i + 1) % polygon.length])
      if (t !== null) ts.push(t)
    })
  }
  if (ts.length === 2) return [[a, b]]
  const at = (t: number): Vec2 => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })
  const sorted = [...new Set(ts)].sort((p, q) => p - q)
  const pieces: [Vec2, Vec2][] = []
  for (let i = 0; i + 1 < sorted.length; i++) {
    const [t0, t1] = [sorted[i], sorted[i + 1]]
    if (t1 - t0 < 1e-9) continue
    const mid = at((t0 + t1) / 2)
    if (footprints.some((polygon) => pointInPolygon(mid, polygon))) continue
    const [p0, p1] = [at(t0), at(t1)]
    if (Math.hypot(p1.x - p0.x, p1.z - p0.z) < MIN_BEAM_PIECE) continue
    pieces.push([p0, p1])
  }
  return pieces
}

/** Where segment a-b crosses segment c-d, as a fraction along a-b, or null when they do not cross. */
function segmentCrossing(a: Vec2, b: Vec2, c: Vec2, d: Vec2): number | null {
  const r = { x: b.x - a.x, z: b.z - a.z }
  const s = { x: d.x - c.x, z: d.z - c.z }
  const denom = r.x * s.z - r.z * s.x
  if (Math.abs(denom) < 1e-12) return null
  const ca = { x: c.x - a.x, z: c.z - a.z }
  const t = (ca.x * s.z - ca.z * s.x) / denom
  const u = (ca.x * r.z - ca.z * r.x) / denom
  return t > 1e-9 && t < 1 - 1e-9 && u >= 0 && u <= 1 ? t : null
}

/** n positions, spacing apart and centred, so both ends have equal margins within a length. */
export function centredPositions(length: number, spacing: number): number[] {
  const n = Math.floor(length / spacing + 1e-9)
  return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * spacing)
}

/**
 * A line a rafter runs along: `origin` plus `dir` times u. `split` is the u where the two slopes meet (a gable's
 * ridge, a butterfly's valley), or none for a shed's single slope; `reach` is a u well outside the roof.
 */
interface Line {
  origin: Vec2
  dir: Vec2
  split?: number
  reach: number
}

/**
 * The lines the rafters run along: across a gable or butterfly (split at the ridge or valley), down a shed's fall. Laid
 * out on the face outline the roof is built on, so the split is where its slopes really meet.
 */
function rafterLines(roof: RoofShape, spacing: number, faces?: readonly EdgeFace[]): Line[] {
  const nodes = faceOutline(roof.nodes, faces)
  const centre = meanOf(nodes)
  const reach = Math.max(1, ...nodes.map((p) => Math.hypot(p.x - centre.x, p.z - centre.z))) * 2 + 1
  if (roof.style === 'shed') {
    const k = roof.highEdge ?? 0
    const n = nodes.length
    const a = nodes[k]
    const b = nodes[(k + 1) % n]
    const along = unit(sub(b, a))
    const fall = unit(sub(meanOf([nodes[(k + 2) % n], nodes[(k + 3) % n]]), meanOf([a, b])))
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    return centredPositions(length, spacing).map((s) => ({ origin: add(centre, scale(along, s)), dir: fall, reach }))
  }
  const frame = gableFrame(nodes, roof.pitchDeg, roof.ridgeAlongFirstEdge, 0)
  // A gable's ridge sits at its own profile's across; a butterfly's valley on the centre line.
  const split = roof.style === 'gable' ? gableProfile(frame.halfAcross, roof.pitchDeg, roof.pitchDegB).ridgeAcross : 0
  return centredPositions(2 * frame.halfAlong, spacing).map((s) => ({ origin: add(frame.centre, scale(frame.axis, s)), dir: frame.across, split, reach }))
}

/** Each rafter: the stretch of every line over one slope, from the ridge (or valley) down to the outer wall face. */
function rafterBeams(drawn: (p: Vec2) => RoofSurface | null, roof: RoofShape, spacing: number, size: number, footprints: readonly (readonly Vec2[])[], taken: readonly StopBand[], outers: readonly number[], faces?: readonly EdgeFace[]): Beam[] {
  const beams: Beam[] = []
  for (const line of rafterLines(roof, spacing, faces)) {
    const at = (u: number): Vec2 => add(line.origin, scale(line.dir, u))
    const beside = { x: -line.dir.z * HAIR, z: line.dir.x * HAIR }
    const surface = (p: Vec2) => drawn(p) ?? (taken.length ? (drawn(add(p, beside)) ?? drawn(sub(p, beside))) : null)
    const inside = (p: Vec2) => surface(p) !== null
    const cover = coverOf(line, beside, taken)
    // The roof is one run along the line, but for what taller walls take of it: a run each side of them.
    for (const [from, to] of clearOf(cover, line.reach)) {
      // From its middle, or its end nearest that; a hair off it where it falls between two slopes (a turned butterfly's valley).
      const middle = from > 0 ? from : to < 0 ? to : 0
      const start = [middle, middle + INSIDE, middle - INSIDE].find((u) => u >= from && u <= to && inside(at(u)))
      if (start === undefined) continue
      // Its two ends, by halving between inside and outside.
      const lo = edgeOf((u) => inside(at(u)), start, from)
      const hi = edgeOf((u) => inside(at(u)), start, to)
      // An outline end moves in to the wall's outer face: the eave's overhang, the edge's own line being the wall's. One
      // at a taller wall's face (v51) only from as far as it lies past the wall under the edge.
      const inset = (u: number, atFace: boolean) => (atFace ? pastWalls(roof, at(u), line.dir, outers) : insetOf(roof, at(u)))
      const cuts = [lo, ...(line.split !== undefined && line.split > lo && line.split < hi ? [line.split] : []), hi]
      for (let i = 0; i + 1 < cuts.length; i++) {
        const u0 = cuts[i]
        const u1 = cuts[i + 1]
        const [startsAtWall, endsAtWall] = [i === 0 && u0 - from < INSIDE, i + 2 === cuts.length && to - u1 < INSIDE]
        const a = i === 0 ? add(at(u0), scale(line.dir, inset(u0, startsAtWall))) : at(u0)
        const b = i + 2 === cuts.length ? add(at(u1), scale(line.dir, -inset(u1, endsAtWall))) : at(u1)
        // As beside a dormer, a wall leaves no stub of one.
        if ((b.x - a.x) * line.dir.x + (b.z - a.z) * line.dir.z < (startsAtWall || endsAtWall ? MIN_BEAM_PIECE : EPS)) continue
        for (const [p, q] of piecesOutside(a, b, footprints)) beams.push(...beamBetween(surface, p, q, size))
      }
    }
  }
  return beams
}

/** m: how far to either side of its line a rafter is read beside taller walls; a cut roof's edges lie on a 0.1 mm grid */
const HAIR = 1e-4

/**
 * v51: the stretches of a rafter's line that the taller walls take. Read a hair to either side of it: along a wall's very
 * face, or where two pieces of the walls meet, rounding would say which side it is on. The walls take it only where they
 * take both sides, and each stretch ends where the line itself meets the wall.
 */
function coverOf({ origin, dir }: Line, beside: Vec2, taken: readonly StopBand[]): [number, number][] {
  const [on, left, right] = [origin, add(origin, beside), sub(origin, beside)].map((from) => bandCover({ origin: from, along: dir }, taken))
  const off = (u: number) => (end: number) => Math.abs(end - u)
  const exact = (u: number) => on.flat().filter((end) => off(u)(end) < INSIDE).sort((p, q) => off(u)(p) - off(u)(q))[0] ?? u
  return left.flatMap(([a, b]) => right.map(([c, d]): [number, number] => [exact(Math.max(a, c)), exact(Math.min(b, d))])).filter(([a, b]) => b > a)
}

/** What of a line, from -reach to reach along it, no stretch covers. */
function clearOf(cover: readonly (readonly [number, number])[], reach: number): [number, number][] {
  const clear: [number, number][] = []
  let from = -reach
  for (const [low, high] of [...cover].sort((a, b) => a[0] - b[0])) {
    if (low > from) clear.push([from, Math.min(low, reach)])
    from = Math.max(from, high)
  }
  if (from < reach) clear.push([from, reach])
  return clear
}

/** Where along a line the inside run ends: `from` is inside, `to` outside; halved down to the edge. */
function edgeOf(inside: (u: number) => boolean, from: number, to: number): number {
  let inner = from
  let outer = to
  for (let i = 0; i < 48; i++) {
    const mid = (inner + outer) / 2
    if (inside(mid)) inner = mid
    else outer = mid
  }
  return inner
}

/** The gable's ridge beam, under the ridge, in the pieces no dormer takes. `insets`: per edge, how far in from the frame's end it ends there. */
function ridgeBeams(doc: HouseDoc, roof: RoofShape, insets: readonly number[], size: number, footprints: readonly (readonly Vec2[])[], faces?: readonly EdgeFace[]): Beam[] {
  const base = levelTop(doc, roof.levelId) + roof.baseOffset
  // On the face outline, as the gable is built: its ridge moves toward a thicker eave wall (SPEC R2 rule P3).
  const nodes = faceOutline(roof.nodes, faces)
  const frame = gableFrame(nodes, roof.pitchDeg, roof.ridgeAlongFirstEdge, base)
  const ends = gableOverhangs(nodes, frame, insets).ends
  if (ends[0] + ends[1] > 2 * frame.halfAlong - MIN_BEAM_PIECE) return []
  const { ridgeAcross } = gableProfile(frame.halfAcross, roof.pitchDeg, roof.pitchDegB)
  const onRidge = (s: number) => add(add(frame.centre, scale(frame.across, ridgeAcross)), scale(frame.axis, s))
  const a = onRidge(-frame.halfAlong + ends[0])
  const b = onRidge(frame.halfAlong - ends[1])
  const surface = roofSurfaces(doc, roof)
  return piecesOutside(a, b, footprints).flatMap(([p, q]) => beamBetween(surface, p, q, size))
}

/** m: an end on the very line the roof ends on is read this far in from it */
const INSIDE = 1e-3

/** A beam whose top is just under the roof's underside at both its plan ends; none where no roof is over one. */
function beamBetween(surface: (p: Vec2) => RoofSurface | null, a: Vec2, b: Vec2, size: number): Beam[] {
  const inward = scale(unit(sub(b, a)), INSIDE)
  const [atA, atB] = [surface(a) ?? surface(add(a, inward)), surface(b) ?? surface(sub(b, inward))]
  if (!atA || !atB) return []
  return [{ a: { x: a.x, y: atA.under - size, z: a.z }, b: { x: b.x, y: atB.under - size, z: b.z }, size }]
}

/**
 * v51: how far along its line (`dir`) a rafter's end at a taller wall's face lies past the wall under the edge it runs out
 * over (`outers`: how far out those walls' faces lie), at most the overhang there; none where it is not past it. An edge it
 * runs along, as beside a corner that is not square, does not end it.
 */
function pastWalls(roof: RoofShape, p: Vec2, dir: Vec2, outers: readonly number[]): number {
  const turn = Math.sign(signedArea(roof.nodes))
  let past = 0
  roof.nodes.forEach((a, i) => {
    const along = unit(sub(roof.nodes[(i + 1) % roof.nodes.length], a))
    const out = { x: turn * along.z, z: -turn * along.x }
    const across = Math.abs(dir.x * out.x + dir.z * out.z)
    if (across < Math.SQRT1_2) return
    const beyond = (p.x - a.x) * out.x + (p.z - a.z) * out.z - outers[i]
    past = Math.max(past, Math.min(beyond, roof.overhangs[i] ?? 0) / across)
  })
  return past
}

/** How far an outline point lies out from the wall's outer face: the overhang of the nearest edge. */
function insetOf(roof: RoofShape, p: Vec2): number {
  const n = roof.nodes.length
  let best = 0
  let bestDistance = Infinity
  for (let i = 0; i < n; i++) {
    const d = distanceToSegment(p, roof.nodes[i], roof.nodes[(i + 1) % n])
    if (d < bestDistance) {
      bestDistance = d
      best = i
    }
  }
  return roof.overhangs[best] ?? 0
}

/** The matrix that draws the box of a beam: its width across, its depth up, its length along the centre line. */
export function beamMatrix(beam: Beam): number[] {
  const z = { x: beam.b.x - beam.a.x, y: beam.b.y - beam.a.y, z: beam.b.z - beam.a.z }
  const len = Math.hypot(z.x, z.y, z.z)
  const zn = { x: z.x / len, y: z.y / len, z: z.z / len }
  // Across: level, perpendicular to the beam. Depth: perpendicular to both.
  const x = unitV(cross(zn, { x: 0, y: 1, z: 0 }))
  const y = cross(zn, x)
  const mid = { x: (beam.a.x + beam.b.x) / 2, y: (beam.a.y + beam.b.y) / 2, z: (beam.a.z + beam.b.z) / 2 }
  return [
    x.x * beam.size, x.y * beam.size, x.z * beam.size, 0,
    y.x * 2 * beam.size, y.y * 2 * beam.size, y.z * 2 * beam.size, 0,
    zn.x * len, zn.y * len, zn.z * len, 0,
    mid.x, mid.y, mid.z, 1,
  ]
}

const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, z: a.z + b.z })
const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, z: a.z - b.z })
const scale = (a: Vec2, k: number): Vec2 => ({ x: a.x * k, z: a.z * k })
const unit = (a: Vec2): Vec2 => {
  const len = Math.hypot(a.x, a.z)
  return { x: a.x / len, z: a.z / len }
}
const meanOf = (points: readonly Vec2[]): Vec2 => scale(points.reduce((s, p) => add(s, p), { x: 0, z: 0 }), 1 / points.length)
function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const d = sub(b, a)
  const len2 = d.x * d.x + d.z * d.z
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.z - a.z) * d.z) / len2))
  return Math.hypot(p.x - (a.x + d.x * t), p.z - (a.z + d.z * t))
}
const cross = (u: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }) => ({
  x: u.y * v.z - u.z * v.y,
  y: u.z * v.x - u.x * v.z,
  z: u.x * v.y - u.y * v.x,
})
const unitV = (u: { x: number; y: number; z: number }) => {
  const len = Math.hypot(u.x, u.y, u.z)
  return { x: u.x / len, y: u.y / len, z: u.z / len }
}