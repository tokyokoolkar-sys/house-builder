// What dragging each handle of a selected roof means. Pure: the components turn the
// pointer into a ray or a point, and these say what the roof becomes.
import { ROOF_OVERHANG_MAX, ROOF_PITCH_MAX, ROOF_PITCH_MIN, WALL_THICKNESS } from '../../core/constants'
import { distance, signedArea } from '../../core/geometry'
import { hasLevelAbove, levelTop } from '../../core/levels'
import type { HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { curveLength, curvePointAt, type Curve } from '../walls'
import { gableFrame } from './geometry'
import { circleOf, edgeOf, isStraightRectangle, sampleOutline } from './outline'
import { gableLift, reachFromOutline, roofSink } from './roofGeometry'

const BEND_STEP = 0.25
/** how close a wall's ends must be to an edge's for the edge to follow its curve */
const SAME_END = 0.01
const WALL_BULGE_SNAP = 0.3
/** overhang steps per metre: 0.05 m */
const OVERHANG_STEPS = 20

export interface Point3 {
  x: number
  y: number
  z: number
}

/** A roof's base in the house: its level's top (less its sink, when a flat roof hangs under a level), raised by its base offset. */
export const baseOf = (roof: RoofShape, doc: HouseDoc): number =>
  levelTop(doc, roof.levelId) - roofSink(roof, hasLevelAbove(doc, roof.levelId)) + roof.baseOffset

/**
 * The bulge a drag asks for with the pointer over `point`, seen from above: like a
 * wall bend, except that a wall joining the same two points wins when it is close.
 */
export function edgeBulgeUnder(a: Vec2, b: Vec2, point: Vec2, walls: readonly Curve[]): number {
  const chord = distance(a, b)
  if (chord === 0) return 0
  // The chord's left normal, as wallLeftNormal has it.
  const left = { x: (b.z - a.z) / chord, z: -(b.x - a.x) / chord }
  const away = (point.x - (a.x + b.x) / 2) * left.x + (point.z - (a.z + b.z) / 2) * left.z

  const joins = (p: Vec2, q: Vec2) => distance(p, a) <= SAME_END && distance(q, b) <= SAME_END
  const matching = walls
    .flatMap((wall) => {
      if (joins(wall.a, wall.b)) return [wall.bulge]
      // Drawn the other way round, its left is this edge's right.
      return joins(wall.b, wall.a) ? [-wall.bulge + 0] : []
    })
    .filter((bulge) => Math.abs(bulge - away) <= WALL_BULGE_SNAP)
    .sort((p, q) => Math.abs(p - away) - Math.abs(q - away))
  if (matching.length) return matching[0]

  if (Math.abs(away) <= BEND_STEP / 2) return 0
  const snapped = Math.round(Math.abs(away) / BEND_STEP) * BEND_STEP
  return Math.sign(away) * Math.min(snapped, chord / 2)
}

/** The roof with one node moved; its two edges keep their bulges, up to the half circle of the new chord. */
export function moveNode(roof: RoofShape, index: number, to: Vec2): RoofShape {
  const nodes = roof.nodes.map((p, i) => (i === index ? { x: to.x, z: to.z } : p))
  const before = (index + nodes.length - 1) % nodes.length
  const bulges = roof.bulges.map((bulge, i) => {
    if (i !== index && i !== before) return bulge
    const half = distance(nodes[i], nodes[(i + 1) % nodes.length]) / 2
    return Math.abs(bulge) <= half ? bulge : Math.sign(bulge) * half
  })
  return { ...roof, nodes, bulges }
}

export const withBulge = (roof: RoofShape, index: number, bulge: number): RoofShape => ({
  ...roof,
  bulges: roof.bulges.map((old, i) => (i === index ? bulge : old)),
})

const dot3 = (a: Point3, b: Point3) => a.x * b.x + a.y * b.y + a.z * b.z

/**
 * Where along the line `point + t·direction` the ray passes closest: the t a drag
 * along that line asks for. Null when the ray runs too nearly along it to tell.
 */
export function paramOnLine(rayOrigin: Point3, rayDirection: Point3, point: Point3, direction: Point3): number | null {
  const offset = { x: point.x - rayOrigin.x, y: point.y - rayOrigin.y, z: point.z - rayOrigin.z }
  const a = dot3(direction, direction)
  const b = dot3(direction, rayDirection)
  const c = dot3(rayDirection, rayDirection)
  const denominator = a * c - b * b
  if (denominator <= 1e-3 * a * c) return null
  return (b * dot3(rayDirection, offset) - c * dot3(direction, offset)) / denominator
}

/** The ridge's middle (gable) or the apex (cone) of a roof, at a given pitch. `base` is the roof's base in the house. */
export function ridgeHandle(roof: RoofShape, base: number): Point3 | null {
  if (roof.style === 'gable' && isStraightRectangle(roof.nodes, roof.bulges)) {
    const { centre, ridgeHeight } = gableFrame(roof.nodes, roof.pitchDeg, roof.ridgeAlongFirstEdge, base)
    return { x: centre.x, y: ridgeHeight + gableLift(roof.pitchDeg), z: centre.z }
  }
  const circle = roof.style === 'cone' ? circleOf(roof.nodes, roof.bulges) : null
  if (!circle) return null
  const run = reachFromOutline(roof.overhang) + circle.radius
  return { x: circle.center.x, y: base + run * Math.tan((roof.pitchDeg * Math.PI) / 180), z: circle.center.z }
}

/**
 * The whole-degree pitch whose ridge or apex comes nearest `height`. Tried one by
 * one, since the gable's lift also changes with the pitch.
 */
export function pitchForHeight(roof: RoofShape, height: number, base: number): number {
  let best = roof.pitchDeg
  let bestMiss = Infinity
  for (let pitchDeg = ROOF_PITCH_MIN; pitchDeg <= ROOF_PITCH_MAX; pitchDeg++) {
    const ridge = ridgeHandle({ ...roof, pitchDeg }, base)
    const miss = ridge ? Math.abs(ridge.y - height) : Infinity
    if (miss < bestMiss) {
      best = pitchDeg
      bestMiss = miss
    }
  }
  return best
}

/**
 * The line the eave handle travels: it sits at `origin + overhang·direction`, outside
 * the middle of the first edge. Null for an outline that has no sides to be outside of.
 */
export function eaveLine(roof: RoofShape, base: number): { origin: Point3; direction: Point3 } | null {
  const edge = edgeOf(roof.nodes, roof.bulges, 0)
  const chord = distance(edge.a, edge.b)
  if (chord === 0) return null
  const middle = curvePointAt(edge, curveLength(edge) / 2)
  // An arc runs parallel to its chord at its midpoint, so one normal serves both.
  const winding = signedArea(sampleOutline(roof.nodes, roof.bulges)) > 0 ? 1 : -1
  const out = { x: (winding * (edge.b.z - edge.a.z)) / chord, z: (-winding * (edge.b.x - edge.a.x)) / chord }

  let height = roof.style === 'flat' ? base + roof.slabThickness : base
  let slope = 0
  if (roof.style === 'gable' && isStraightRectangle(roof.nodes, roof.bulges)) {
    const { ridgeHeight } = gableFrame(roof.nodes, roof.pitchDeg, roof.ridgeAlongFirstEdge, base)
    const lift = gableLift(roof.pitchDeg)
    if (roof.ridgeAlongFirstEdge) {
      // The first edge is an eave: it drops as it reaches out.
      height = base + lift
      slope = -Math.tan((roof.pitchDeg * Math.PI) / 180)
    } else {
      // The first edge is a gable end, whose outer middle is the ridge's end.
      height = ridgeHeight + lift
    }
  }
  return { origin: { x: middle.x, y: height, z: middle.z }, direction: { x: out.x + 0, y: slope, z: out.z + 0 } }
}

export const snapOverhang = (metres: number): number =>
  Math.min(ROOF_OVERHANG_MAX, Math.max(0, Math.round(metres * OVERHANG_STEPS) / OVERHANG_STEPS)) + 0

/** The overhang a drag that reaches `reach` metres out from the outline asks for, measured from the outer wall face. */
export const overhangFromReach = (reach: number): number => snapOverhang(reach - WALL_THICKNESS / 2)
