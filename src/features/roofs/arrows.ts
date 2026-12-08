// Where the arrows of a selected roof sit and which way they point (SPEC v9 Q4–Q6, Q10, Q11): a side arrow on
// every edge, a top arrow, an overhang wedge per edge and a cone's radius arrow. Pure: the components draw them,
// and the roof's own geometry says where its eaves and ridge are.
import { ROOF_PITCH_MAX, ROOF_PITCH_MIN } from '../../core/constants'
import { winding } from '../../core/pullEdge'
import type { RoofShape, Vec2 } from '../../core/types'
import type { Point3 } from '../../scene/arrowMath'
import { curveLength, curvePointAt } from '../walls'
import { tangentAt } from '../walls/arc'
import { gableFrame } from './geometry'
import { circleOf, edgeOf } from './outline'
import { drawnStyle, gableProfile, reachFromOutline } from './roofGeometry'

/** Where an arrow's tail sits and the way it points (unit). */
export interface ArrowSpec {
  at: Point3
  direction: Point3
}

/** A pitch arrow also says how far its tail is, horizontally, from the eave it pivots on. */
export interface PitchArrowSpec extends ArrowSpec {
  run: number
}

/** how far along its edge, from the edge's first node, a wedge sits (SPEC v9 Q11) */
const WEDGE_AT = 1 / 4
/** an edge whose chord is shorter than this, in metres, has no wedge: its overhang stays on the card */
const WEDGE_MIN_CHORD = 1

const rad = (deg: number) => (deg * Math.PI) / 180
/** never -0: it would show up in comparisons and in labels */
const clean = (p: Point3): Point3 => ({ x: p.x + 0, y: p.y + 0, z: p.z + 0 })

/**
 * The unit vector out of the roof at `along` metres from edge i's first node: the chord's normal on a
 * straight edge, and on an arc the radius there. Either way round the outline runs.
 */
function outwardAt(roof: RoofShape, i: number, along: number): Vec2 {
  const tangent = tangentAt(edgeOf(roof.nodes, roof.bulges, i), along)
  const sign = winding(roof.nodes, roof.bulges)
  return { x: sign * tangent.z + 0, z: -sign * tangent.x + 0 }
}

/** The middle of a roof's outline, on the ground plane: a cone's centre, else the mean of its points. */
function centreOf(roof: RoofShape): Vec2 {
  const circle = drawnStyle(roof) === 'cone' ? circleOf(roof.nodes, roof.bulges) : null
  if (circle) return circle.center
  const n = roof.nodes.length
  return { x: roof.nodes.reduce((sum, p) => sum + p.x, 0) / n, z: roof.nodes.reduce((sum, p) => sum + p.z, 0) / n }
}

const chordOf = (roof: RoofShape, i: number): number => {
  const { a, b } = edgeOf(roof.nodes, roof.bulges, i)
  return Math.hypot(b.x - a.x, b.z - a.z)
}

/**
 * Edge i's side arrow: on the drawn outline at the middle of the edge (an arc edge's arc middle), at the
 * roof's base, pointing straight out. Null for an edge with no length.
 */
export function sideArrow(roof: RoofShape, index: number, base: number): ArrowSpec | null {
  if (chordOf(roof, index) === 0) return null
  const edge = edgeOf(roof.nodes, roof.bulges, index)
  const along = curveLength(edge) / 2
  const middle = curvePointAt(edge, along)
  const out = outwardAt(roof, index, along)
  return { at: clean({ x: middle.x, y: base, z: middle.z }), direction: clean({ x: out.x, y: 0, z: out.z }) }
}

/**
 * Edge i's overhang wedge: on the edge's eave line a quarter of the way along it from its first node (on an
 * arc, a quarter of its length), pointing straight out. `base` is the roof's base in the house; `support`, for
 * a flat roof, how far out the face of what holds the edge up lies (`edgeSupports`). On a gable it stands on
 * the slope's top edge, an eave or an end's rake, at that edge's height there. Null for an edge with no
 * length, and for an edge whose chord is under WEDGE_MIN_CHORD (a cone's edge 0 keeps its wedge).
 */
export function wedgeArrow(roof: RoofShape, index: number, base: number, support?: number): ArrowSpec | null {
  const style = drawnStyle(roof)
  const chord = chordOf(roof, index)
  if (chord === 0 || (style !== 'cone' && chord < WEDGE_MIN_CHORD)) return null
  const edge = edgeOf(roof.nodes, roof.bulges, index)
  const along = curveLength(edge) * WEDGE_AT
  const foot = curvePointAt(edge, along)
  const out = outwardAt(roof, index, along)
  const reach = reachFromOutline(roof.overhangs[index] ?? 0, style === 'flat' ? support : undefined)
  const direction = clean({ x: out.x, y: 0, z: out.z })
  const x = foot.x + out.x * reach
  const z = foot.z + out.z * reach

  if (style === 'gable') {
    const frame = gableFrame(roof.nodes, roof.pitchDeg, roof.ridgeAlongFirstEdge, base)
    const { ridgeAcross, ridgeHeight } = gableProfile(frame.halfAcross, roof.pitchDeg, roof.pitchDegB)
    // The slope's top edge falls from the ridge at the slope's own pitch, so its height at the wedge follows from
    // how far across the roof the wedge stands (an eave is level, an end's rake is not).
    const across = (x - frame.centre.x) * frame.across.x + (z - frame.centre.z) * frame.across.z
    const pitch = across < ridgeAcross ? roof.pitchDeg : roof.pitchDegB
    return { at: clean({ x, y: base + ridgeHeight - Math.abs(across - ridgeAcross) * Math.tan(rad(pitch)), z }), direction }
  }
  // A flat roof's edge is the top of its slab; a cone's, on its base.
  return { at: clean({ x, y: style === 'flat' ? base + roof.slabThickness : base, z }), direction }
}

/** A gable's top arrow: over the middle of its ridge, which sits off the roof's middle when the slopes differ, pointing up. */
export function ridgeArrow(roof: RoofShape, base: number): ArrowSpec | null {
  if (drawnStyle(roof) !== 'gable') return null
  const frame = gableFrame(roof.nodes, roof.pitchDeg, roof.ridgeAlongFirstEdge, base)
  const { ridgeAcross, ridgeHeight } = gableProfile(frame.halfAcross, roof.pitchDeg, roof.pitchDegB)
  const at = {
    x: frame.centre.x + frame.across.x * ridgeAcross,
    y: base + ridgeHeight,
    z: frame.centre.z + frame.across.z * ridgeAcross,
  }
  return { at: clean(at), direction: { x: 0, y: 1, z: 0 } }
}

/** How far both slopes of a gable may move together, in degrees, before either leaves the pitch range. Holds 0 always. */
export function pitchShiftRange(roof: RoofShape): { min: number; max: number } {
  return {
    min: Math.min(0, ROOF_PITCH_MIN - Math.min(roof.pitchDeg, roof.pitchDegB)),
    max: Math.max(0, ROOF_PITCH_MAX - Math.max(roof.pitchDeg, roof.pitchDegB)),
  }
}

/**
 * The shift in both pitches, in degrees, that lifts a gable's ridge by `rise` metres, so the top arrow follows
 * the pointer. Held to pitchShiftRange, which is what stops the pull.
 */
export function pitchShiftAfterDrag(roof: RoofShape, rise: number): number {
  const { halfAcross } = gableFrame(roof.nodes, roof.pitchDeg, roof.ridgeAlongFirstEdge, 0)
  const height = (shift: number) => gableProfile(halfAcross, roof.pitchDeg + shift, roof.pitchDegB + shift).ridgeHeight
  const { min, max } = pitchShiftRange(roof)
  const target = height(0) + rise
  if (target <= height(min)) return min
  if (target >= height(max)) return max
  // The ridge only rises as the slopes steepen, so the shift that reaches the target can be found by halving.
  let [low, high] = [min, max]
  for (let step = 0; step < 40; step++) {
    const middle = (low + high) / 2
    if (height(middle) < target) low = middle
    else high = middle
  }
  return (low + high) / 2
}

/** A cone's apex arrow: at the tip, pointing up; `run` is the cone's radius at its base. Null for any other roof. */
export function apexArrow(roof: RoofShape, base: number): PitchArrowSpec | null {
  const circle = drawnStyle(roof) === 'cone' ? circleOf(roof.nodes, roof.bulges) : null
  if (!circle) return null
  const run = circle.radius + reachFromOutline(Math.max(...roof.overhangs))
  return {
    at: { x: circle.center.x, y: base + run * Math.tan(rad(roof.pitchDeg)), z: circle.center.z },
    direction: { x: 0, y: 1, z: 0 },
    run,
  }
}

/**
 * A cone's radius arrow: on its drawn circle, at the base, pointing out, straight across from its wedge so
 * that the two never crowd each other. Null for any other roof.
 */
export function radiusArrow(roof: RoofShape, base: number): ArrowSpec | null {
  const circle = drawnStyle(roof) === 'cone' ? circleOf(roof.nodes, roof.bulges) : null
  if (!circle) return null
  const edge = edgeOf(roof.nodes, roof.bulges, 0)
  const foot = curvePointAt(edge, curveLength(edge) * WEDGE_AT)
  const span = Math.hypot(circle.center.x - foot.x, circle.center.z - foot.z)
  // From the wedge's foot through the centre and on: the same way out at the opposite point of the circle.
  const out = { x: (circle.center.x - foot.x) / span, z: (circle.center.z - foot.z) / span }
  return {
    at: clean({ x: circle.center.x + out.x * circle.radius, y: base, z: circle.center.z + out.z * circle.radius }),
    direction: clean({ x: out.x, y: 0, z: out.z }),
  }
}

/** Under the roof's middle, at its base, pointing down. */
export function baseArrow(roof: RoofShape, base: number): ArrowSpec {
  const middle = centreOf(roof)
  return { at: { x: middle.x, y: base, z: middle.z }, direction: { x: 0, y: -1, z: 0 } }
}

/** On top of a flat slab at its middle, pointing up. Flat roofs only. */
export function thicknessArrow(roof: RoofShape, base: number): ArrowSpec | null {
  if (roof.style !== 'flat') return null
  const middle = centreOf(roof)
  return { at: { x: middle.x, y: base + roof.slabThickness, z: middle.z }, direction: { x: 0, y: 1, z: 0 } }
}
