// v38 (SPEC v38 rules 13 and 14): where each face of a wrap runs on its own line, and its place in the wrap's metres.
// A face the wrap runs back along is measured on its wall drawn the other way (reversedWall), so every face here runs
// forward: its own metres from the point of its line beside its wall's start. Pure: no React, no three.
import type { HouseDoc, Side, Vec2, Wall } from '../../../core/types'
import { wallSides } from '../../../core/wallFaces'
import { arcLength, arcOf, circleCircle, leftNormalAt, lineCircle, pointAt, tangentAt } from '../../walls/arc'
import { faceLine, FACE_RADIUS_MIN } from '../facadeGeometry'
import { otherSide, type WrapChain, type WrapFace } from './chain'

/** One face's stretch of a wrap. */
export interface WrapStretch {
  face: WrapFace
  /** the wall as the wrap walks it: drawn the other way (sides swapped) when the face runs back */
  wall: Wall
  /** the face's side of `wall` */
  side: Side
  /** the layer's gap: the line the cells stand on is this far out of the face */
  gap: number
  /** the face's length on its line */
  length: number
  /** where the stretch starts and ends, the face's own metres (below 0 or past `length` round an outside corner) */
  s0: number
  s1: number
}

/** Joints whose lines turn less than this run on as one line: they meet at the node's points (a thickness step). */
const TANGENT_TURN = (5 * Math.PI) / 180
/** A meeting further than this from the node is not the corner's (lines nearly parallel): the node's points instead. */
const JOINT_REACH = 2

const SIGN: Record<Side, 1 | -1> = { left: 1, right: -1 }
const TURN = 2 * Math.PI
/** Radians into (−π, π]. */
const round = (angle: number) => {
  const turned = ((angle % TURN) + TURN) % TURN
  return turned > Math.PI ? turned - TURN : turned
}

type Line = { kind: 'line'; origin: Vec2; along: Vec2 } | { kind: 'circle'; center: Vec2; radius: number; sign: number; start: number }

/** The line a face's cells stand on (the face moved out by the gap); null for one too tight to carry them. */
function lineOf(wall: Wall, side: Side, gap: number): Line | null {
  const arc = arcOf(wall)
  if (!arc) {
    const n = leftNormalAt(wall, 0)
    const reach = SIGN[side] * (wallSides(wall)[side] + gap)
    return { kind: 'line', origin: { x: wall.a.x + n.x * reach, z: wall.a.z + n.z * reach }, along: tangentAt(wall, 0) }
  }
  const face = faceLine(wall, side, gap)
  if (!face || face.radius <= FACE_RADIUS_MIN) return null
  return { kind: 'circle', center: arc.center, radius: face.radius, sign: Math.sign(arc.sweep), start: arc.startAngle }
}

const angleOf = (line: Line & { kind: 'circle' }, x: number) => line.start + (line.sign * x) / line.radius

function pointOn(line: Line, x: number): Vec2 {
  if (line.kind === 'line') return { x: line.origin.x + line.along.x * x, z: line.origin.z + line.along.z * x }
  const angle = angleOf(line, x)
  return { x: line.center.x + line.radius * Math.cos(angle), z: line.center.z + line.radius * Math.sin(angle) }
}

function tangentOn(line: Line, x: number): Vec2 {
  if (line.kind === 'line') return line.along
  const angle = angleOf(line, x)
  return { x: -line.sign * Math.sin(angle), z: line.sign * Math.cos(angle) }
}

/** The face metres of a point on the line, taken as the one nearest `near` (a circle's points repeat each turn). */
function metresOf(line: Line, p: Vec2, near: number): number {
  if (line.kind === 'line') return (p.x - line.origin.x) * line.along.x + (p.z - line.origin.z) * line.along.z
  const angle = Math.atan2(p.z - line.center.z, p.x - line.center.x)
  return near + line.radius * round(line.sign * (angle - angleOf(line, near)))
}

/** Where two lines meet: none, one or two points. */
function meetings(p: Line, q: Line): Vec2[] {
  if (p.kind === 'line' && q.kind === 'line') {
    const cross = p.along.x * q.along.z - p.along.z * q.along.x
    if (Math.abs(cross) < 1e-12) return []
    const t = ((q.origin.x - p.origin.x) * q.along.z - (q.origin.z - p.origin.z) * q.along.x) / cross
    return [pointOn(p, t)]
  }
  if (p.kind === 'line') return lineCircle(p.origin, pointOn(p, 1), q as Line & { kind: 'circle' })
  if (q.kind === 'line') return lineCircle(q.origin, pointOn(q, 1), p)
  return circleCircle(p, q)
}

/**
 * Where the stretch before a joint ends and the one after starts (SPEC v38 rule 14), each in its own metres: where
 * their lines meet nearest the node, or the node's own point on each where they run on as one line, meet far off or
 * not at all.
 */
function joint(before: Line | null, length: number, after: Line | null, node: Vec2): [number, number] {
  const atNode: [number, number] = [length, 0]
  if (!before || !after) return atNode
  const [t, u] = [tangentOn(before, length), tangentOn(after, 0)]
  const turn = Math.atan2(Math.abs(t.x * u.z - t.z * u.x), t.x * u.x + t.z * u.z)
  if (turn < TANGENT_TURN) return atNode
  const far = (p: Vec2) => Math.hypot(p.x - node.x, p.z - node.z)
  const met = meetings(before, after).sort((p, q) => far(p) - far(q))[0]
  if (!met || far(met) > JOINT_REACH) return atNode
  return [metresOf(before, met, length), metresOf(after, met, 0)]
}

/** The face's own wall and side as the wrap walks it. */
function walked(doc: HouseDoc, face: WrapFace): { wall: Wall; side: Side } | null {
  const wall = doc.walls[face.wallId]
  if (!wall) return null
  if (!face.back) return { wall, side: face.side }
  // The wall drawn the other way, as reversedWall draws it (its body where it was), for its line only.
  const back: Wall = { ...wall, a: wall.b, b: wall.a, bulge: -wall.bulge }
  if (wall.offset) back.offset = -wall.offset
  return { wall: back, side: otherSide(face.side) }
}

/** The face's length on its line (patternFaceOf's): a curved line's arc, none for one too tight. */
export function faceLength(wall: Wall, side: Side, gap: number): number {
  const line = faceLine(wall, side, gap)
  return arcLength(wall) * (!line ? 1 : line.radius > FACE_RADIUS_MIN ? line.ratio : 0)
}

/**
 * Each face's stretch of a chain (SPEC v38 rule 14), the layer `gap` out: from a joint, or the wall's start at a free
 * end or a stop, to the next joint or the wall's end. A stretch that would end before it starts is left empty, at the
 * middle of the two. None when a wall of the chain is missing.
 */
export function wrapStretches(doc: HouseDoc, chain: WrapChain, gap: number): WrapStretch[] {
  const faces = chain.faces.map((face) => walked(doc, face))
  if (faces.some((f) => !f)) return []
  const stretches: WrapStretch[] = chain.faces.map((face, k) => {
    const { wall, side } = faces[k]!
    const length = faceLength(wall, side, gap)
    return { face, wall, side, gap, length, s0: 0, s1: length }
  })
  const lines = stretches.map(({ wall, side }) => lineOf(wall, side, gap))
  const count = stretches.length
  for (let k = 0; k < count - (chain.closed ? 0 : 1); k++) {
    const next = (k + 1) % count
    const [s1, s0] = joint(lines[k], stretches[k].length, lines[next], stretches[k].wall.b)
    stretches[k].s1 = s1
    stretches[next].s0 = s0
  }
  for (const stretch of stretches) {
    if (stretch.s1 >= stretch.s0) continue
    const middle = (stretch.s0 + stretch.s1) / 2
    stretch.s0 = stretch.s1 = middle
  }
  return stretches
}

/** The point `x` of the stretch's own metres on the line its cells stand on (the plan's x and z). */
export function stretchPoint(stretch: WrapStretch, x: number): Vec2 {
  const line = lineOf(stretch.wall, stretch.side, stretch.gap)
  return line ? pointOn(line, x) : pointAt(stretch.wall, 0)
}

/**
 * Each face's `at` (SPEC v38 rule 12): the wrap's metres at its own metre 0, the first face's given, each later one
 * following on so a joint has one wrap metre from either side.
 */
export function atsAlong(stretches: readonly WrapStretch[], firstAt: number): number[] {
  const ats = [firstAt]
  for (let k = 1; k < stretches.length; k++) ats.push(ats[k - 1] + stretches[k - 1].s1 - stretches[k].s0)
  return ats
}
