// The pitched roofs v15 adds (SPEC v15 rules 13–15) as plain pieces on the plan: slope faces, each a thin slab
// under a plane, and end pieces, upright strips as thick as a wall that fill under the slopes over a wall (as a
// gable's ends do). roofGeometry builds meshes and cut solids from them, and surface.ts reads heights off them, so
// the two cannot drift apart. Every slope's underside passes through the outer top line of the wall under its eave,
// as a gable's does (gableLift): its top is `drop` above that, rising at the pitch. Pure.
import { WALL_THICKNESS } from '../../core/constants'
import type { RoofShape, Vec2 } from '../../core/types'
import { gableEdgeSlot, gableFrame, gableOverhangs, type GableFrame } from './geometry'
import { straightSkeleton } from './skeleton'

/** One slope: a slab whose top is the plane h + g·p over its outline, and whose underside is `drop` below that. */
export interface SlopeFace {
  /** its outline on the plan */
  polygon: Vec2[]
  h: number
  g: Vec2
  /** straight down from its top to its underside: the slab's thickness across the slope, over cos(pitch) */
  drop: number
}

/** A stretch of an end piece between two places along it; its top runs straight between the heights at each end. */
export interface EndStrip {
  from: number
  to: number
  /** the top's heights at `from` and `to`, on the outer face */
  outer: [number, number]
  /** the same on the inner face */
  inner: [number, number]
}

/**
 * An upright piece under the slopes, on a wall's line: a point at `s` along it and `o` out from its middle is
 * origin + along·s + out·o; its faces are at o = ±half, from `base` up to each strip's top.
 */
export interface EndPiece {
  /** the drawn edge it stands on: an "up to roof" wall along it takes its place (SPEC v15 rule 19) */
  edge: [Vec2, Vec2]
  origin: Vec2
  along: Vec2
  out: Vec2
  half: number
  base: number
  strips: EndStrip[]
}

export interface PitchedPieces {
  faces: SlopeFace[]
  ends: EndPiece[]
}

/** What the pieces are built from besides the roof: where its base is, its slopes' thickness and an edge's reach. */
export interface PitchedBuild {
  base: number
  thickness: number
  /** how far out from the drawn edge an eave with this overhang lies (reachFromOutline) */
  reach: (overhang: number) => number
}

const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, z: a.z + b.z })
const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, z: a.z - b.z })
const scale = (a: Vec2, k: number): Vec2 => ({ x: a.x * k, z: a.z * k })
const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.z * b.z
const cross = (a: Vec2, b: Vec2): number => a.x * b.z - a.z * b.x
const length = (a: Vec2): number => Math.hypot(a.x, a.z)
const unit = (a: Vec2): Vec2 => scale(a, 1 / length(a))
const rad = (deg: number) => (deg * Math.PI) / 180
const HALF_WALL = WALL_THICKNESS / 2

/** closer than this, in metres, two outline points are one */
const SAME_POINT = 1e-6

/** The height of a face's top over a plan point. */
export const faceTop = (face: SlopeFace, p: Vec2): number => face.h + face.g.x * p.x + face.g.z * p.z

/**
 * A plane at `pitchDeg` rising inward from a line through `a` (`inward` unit), with its underside at `base`
 * HALF_WALL outside that line (over the wall's outer face) and its top `drop` above that.
 */
function rising(a: Vec2, inward: Vec2, pitchDeg: number, base: number, thickness: number): Pick<SlopeFace, 'h' | 'g' | 'drop'> {
  const tan = Math.tan(rad(pitchDeg))
  const drop = thickness / Math.cos(rad(pitchDeg))
  return { g: scale(inward, tan), h: base + drop + (HALF_WALL - dot(a, inward)) * tan, drop }
}

/** The four edges of a rectangle by their place in a frame: eaves [-across, +across] and ends [-axis, +axis]. */
export function edgesBySlot(nodes: readonly Vec2[], frame: Pick<GableFrame, 'centre' | 'axis' | 'across'>) {
  const eaves: [Vec2, Vec2][] = [
    [nodes[0], nodes[1]],
    [nodes[0], nodes[1]],
  ]
  const ends: [Vec2, Vec2][] = [
    [nodes[0], nodes[1]],
    [nodes[0], nodes[1]],
  ]
  nodes.forEach((a, i) => {
    const b = nodes[(i + 1) % nodes.length]
    const slot = gableEdgeSlot(frame, a, b)
    ;(slot.kind === 'eave' ? eaves : ends)[slot.side] = [a, b]
  })
  return { eaves, ends }
}

/**
 * A shed (rule 13): one slope, lowest along the edge across from `highEdge` and rising at the pitch towards it. Its
 * two sides are triangles under the slope and its high side a strip from the wall top up to the slope's underside.
 */
export function shedPieces(roof: Pick<RoofShape, 'nodes' | 'overhangs' | 'pitchDeg' | 'highEdge'>, { base, thickness, reach }: PitchedBuild): PitchedPieces {
  const { nodes } = roof
  const high = Math.min(3, Math.max(0, Math.round(roof.highEdge ?? 0)))
  const low = (high + 2) % 4
  const A = nodes[low]
  const B = nodes[(low + 1) % 4]
  const e = unit(sub(B, A))
  const centre = scale(nodes.reduce(add, { x: 0, z: 0 }), 1 / 4)
  let n = { x: -e.z, z: e.x }
  if (dot(sub(centre, A), n) < 0) n = scale(n, -1)
  const span = length(sub(B, A))
  const highMiddle = scale(add(nodes[high], nodes[(high + 1) % 4]), 0.5)
  const width = dot(sub(highMiddle, A), n)
  // The frame's eaves are the low (-n) and high (+n) edges; its ends the sides at A's end (-e) and B's (+e).
  const frame = { centre, axis: e, across: n }
  const sides = gableOverhangs(nodes, frame, roof.overhangs)
  const edges = edgesBySlot(nodes, frame)
  const [rLow, rHigh] = sides.eaves.map(reach)
  const [rA, rB] = sides.ends.map(reach)
  const at = (s: number, d: number) => add(add(A, scale(e, s)), scale(n, d))
  const polygon = [at(-rA, -rLow), at(span + rB, -rLow), at(span + rB, width + rHigh), at(-rA, width + rHigh)]
  const plane = rising(A, n, roof.pitchDeg, base, thickness)
  const tan = Math.tan(rad(roof.pitchDeg))
  // The slope's underside over a line `d` in from the low edge's line.
  const under = (d: number) => base + (d + HALF_WALL) * tan
  const side = (origin: Vec2, out: Vec2, edge: [Vec2, Vec2]): EndPiece => ({
    edge,
    origin,
    along: n,
    out,
    half: HALF_WALL,
    base,
    strips: [{ from: -HALF_WALL, to: width + HALF_WALL, outer: [under(-HALF_WALL), under(width + HALF_WALL)], inner: [under(-HALF_WALL), under(width + HALF_WALL)] }],
  })
  const highSide: EndPiece = {
    edge: edges.eaves[1],
    origin: at(0, width),
    along: e,
    out: n,
    half: HALF_WALL,
    base,
    strips: [{ from: -HALF_WALL, to: span + HALF_WALL, outer: [under(width + HALF_WALL), under(width + HALF_WALL)], inner: [under(width - HALF_WALL), under(width - HALF_WALL)] }],
  }
  return { faces: [{ polygon, ...plane }], ends: [side(A, scale(e, -1), edges.ends[0]), side(B, e, edges.ends[1]), highSide] }
}

/**
 * A butterfly (rule 14): a gable's frame turned upside down. Slope A (the -across side, pitchDeg) and slope B
 * (pitchDegB) fall inward from their eaves to a valley on the centre line, whose underside is on the base. Its ends
 * are a V of two triangles down to the valley; over each eave a strip fills up to the slope, as a shed's high side.
 */
export function butterflyPieces(
  roof: Pick<RoofShape, 'nodes' | 'overhangs' | 'pitchDeg' | 'pitchDegB' | 'ridgeAlongFirstEdge'>,
  { base, thickness, reach }: PitchedBuild,
): PitchedPieces {
  const frame = gableFrame(roof.nodes, roof.pitchDeg, roof.ridgeAlongFirstEdge, base)
  const { centre, axis, across, halfAlong, halfAcross } = frame
  const sides = gableOverhangs(roof.nodes, frame, roof.overhangs)
  const edges = edgesBySlot(roof.nodes, frame)
  const at = (u: number, v: number) => add(add(centre, scale(across, u)), scale(axis, v))
  const [v0, v1] = sides.ends.map((overhang) => halfAlong + reach(overhang))
  const pitches = [roof.pitchDeg, roof.pitchDegB]
  const faces: SlopeFace[] = [-1, 1].map((s, i) => {
    const out = halfAcross + reach(sides.eaves[i])
    const tan = Math.tan(rad(pitches[i]))
    const drop = thickness / Math.cos(rad(pitches[i]))
    // Its underside is on the base at the valley and rises `tan` per metre out: h + g·p with g pointing out.
    const g = scale(across, s * tan)
    const polygon = s < 0 ? [at(-out, -v0), at(0, -v0), at(0, v1), at(-out, v1)] : [at(0, -v0), at(out, -v0), at(out, v1), at(0, v1)]
    return { polygon, g, h: base + drop - dot(centre, g), drop }
  })
  const tanOf = (i: number) => Math.tan(rad(pitches[i]))
  // The slope's underside over a line `u` out from the valley, on side i.
  const under = (i: number, u: number) => base + u * tanOf(i)
  const wide = halfAcross + HALF_WALL
  const ends: EndPiece[] = [-1, 1].map((s, i) => ({
    edge: edges.ends[i],
    origin: at(0, s * halfAlong),
    along: across,
    out: scale(axis, s),
    half: HALF_WALL,
    base,
    strips: [
      { from: -wide, to: 0, outer: [under(0, wide), base], inner: [under(0, wide), base] },
      { from: 0, to: wide, outer: [base, under(1, wide)], inner: [base, under(1, wide)] },
    ],
  }))
  const eaves: EndPiece[] = [-1, 1].map((s, i) => {
    const [outer, inner] = [under(i, halfAcross + HALF_WALL), under(i, halfAcross - HALF_WALL)]
    return {
      edge: edges.eaves[i],
      origin: at(s * halfAcross, 0),
      along: axis,
      out: scale(across, s),
      half: HALF_WALL,
      base,
      strips: [{ from: -(halfAlong + HALF_WALL), to: halfAlong + HALF_WALL, outer: [outer, outer], inner: [inner, inner] }],
    }
  })
  return { faces, ends: [...ends, ...eaves] }
}

/** The last few hip outlines worked out: a roof's skeleton is asked for on every draw. */
const hipCache = new Map<string, ReturnType<typeof straightSkeleton>>()
const HIP_CACHE_SIZE = 64

function skeletonOf(nodes: readonly Vec2[]) {
  const key = JSON.stringify(nodes)
  if (hipCache.has(key)) return hipCache.get(key)!
  const faces = straightSkeleton(nodes)
  if (hipCache.size >= HIP_CACHE_SIZE) hipCache.delete(hipCache.keys().next().value!)
  hipCache.set(key, faces)
  return faces
}

/** True when the outline can carry a hip roof: straight edges, no two points together, and a skeleton that works out. */
export function hipFits(nodes: readonly Vec2[], bulges: readonly number[]): boolean {
  if (nodes.length < 3 || bulges.some((bulge) => bulge !== 0)) return false
  if (nodes.some((p, i) => length(sub(p, nodes[(i + 1) % nodes.length])) < SAME_POINT)) return false
  return skeletonOf(nodes) !== null
}

/**
 * A hip (rule 15): every edge rises inward at the pitch from its eave, and the faces meet along the outline's straight
 * skeleton. Each face reaches out past its edge to its eave, the edge pushed out by its own reach, the corners
 * mitred; the slopes keep the pitch, so each still passes through its own wall's outer top line. Null when the
 * outline cannot carry one (hipFits).
 */
export function hipPieces(roof: Pick<RoofShape, 'nodes' | 'bulges' | 'overhangs' | 'pitchDeg'>, { base, thickness, reach }: PitchedBuild): PitchedPieces | null {
  const { nodes } = roof
  if (!hipFits(nodes, roof.bulges)) return null
  const skeleton = skeletonOf(nodes)!
  const count = nodes.length
  let twice = 0
  nodes.forEach((a, i) => (twice += cross(a, nodes[(i + 1) % count])))
  const way = twice > 0 ? 1 : -1
  const lines = nodes.map((a, i) => {
    const dir = unit(sub(nodes[(i + 1) % count], a))
    const inward = scale({ x: -dir.z, z: dir.x }, way)
    // The eave's line: the edge's line moved out by its reach.
    return { a, dir, inward, eave: dot(inward, a) - reach(roof.overhangs[i] ?? 0) }
  })
  const eaveCorners = nodes.map((node, k) => {
    const before = lines[(k + count - 1) % count]
    const after = lines[k]
    const det = cross(before.inward, after.inward)
    // Two edges on one line: the corner is pushed straight out, as far as the later edge reaches.
    if (Math.abs(det) < 1e-9) return add(node, scale(after.inward, after.eave - dot(after.inward, node)))
    // Where inward·x = eave on both lines.
    return {
      x: (before.eave * after.inward.z - after.eave * before.inward.z) / det,
      z: (before.inward.x * after.eave - after.inward.x * before.eave) / det,
    }
  })
  // Two neighbouring faces' planes meet on the line from their corner that halves the angle between their edges (each
  // rises at the pitch from its own edge's line). Out over the eaves the seam carries on along that line until it
  // leaves the eave outline, so the faces meet there with no step even where the two overhangs differ.
  const seams = nodes.map((node, k) => {
    const before = lines[(k + count - 1) % count]
    const after = lines[k]
    const corner = { point: eaveCorners[k], onAfter: true, alsoCorner: false }
    const out = scale(add(before.inward, after.inward), -1)
    if (Math.abs(cross(before.inward, after.inward)) < 1e-9 || length(out) < 1e-9) return corner
    const d = unit(out)
    const hit = (line: (typeof lines)[number]) => (line.eave - dot(line.inward, node)) / dot(line.inward, d)
    const [tBefore, tAfter] = [hit(before), hit(after)]
    if (!(tBefore > 0 && tAfter > 0) || Math.abs(tBefore - tAfter) < SAME_POINT) return corner
    // A convex corner's eaves are left where the first of the two lines is crossed, a reflex one's at the last.
    const convex = cross(before.dir, after.dir) * way > 0
    const onAfter = convex ? tAfter < tBefore : tAfter > tBefore
    return { point: add(node, scale(d, onAfter ? tAfter : tBefore)), onAfter, alsoCorner: true }
  })
  const faces = skeleton.map(({ edge, polygon }): SlopeFace => {
    const [first, ...rest] = polygon
    const [start, end] = [seams[edge], seams[(edge + 1) % count]]
    // This face (the "after" one at its start corner) keeps the eave corner when the seam leaves on the line before it.
    const head = start.alsoCorner && !start.onAfter ? [start.point, eaveCorners[edge]] : [start.point]
    const tail = end.alsoCorner && end.onAfter ? [eaveCorners[(edge + 1) % count], end.point] : [end.point]
    const outline = [...head, ...tail, ...rest, first]
    return { polygon: outline, ...rising(lines[edge].a, lines[edge].inward, roof.pitchDeg, base, thickness) }
  })
  return { faces, ends: [] }
}
