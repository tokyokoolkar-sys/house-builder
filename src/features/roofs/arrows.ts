// Where the arrows of a selected roof sit and which way they point (SPEC v9 Q4–Q6, Q10, Q11): a side arrow on
// every edge, a top arrow, an overhang wedge per edge and a cone's radius arrow. Pure: the components draw them,
// and the roof's own geometry says where its eaves and ridge are.
import { ROOF_PITCH_MAX, ROOF_PITCH_MIN } from '../../core/constants'
import { winding } from '../../core/pullEdge'
import type { RoofShape, Vec2 } from '../../core/types'
import type { EdgeFace } from './edgeSupports'
import type { Point3 } from '../../scene/arrowMath'
import { curveLength, curvePointAt } from '../walls'
import { tangentAt } from '../walls/arc'
import { gableEdgeSlot, gableFrame } from './geometry'
import { circleOf, edgeOf, effectiveOuters, faceOutline } from './outline'
import { faceTop } from './pitched'
import { pointInPolygon } from '../../core/geometry'
import { builtFaces, coneSupport, drawnStyle, gableProfile, pitchedPiecesOf, reachFromOutline } from './roofGeometry'

/** Where an arrow's tail sits and the way it points (unit). */
export interface ArrowSpec {
  at: Point3
  direction: Point3
}

/** A pitch arrow also says how far its tail is, horizontally, from the eave it pivots on. */
export interface PitchArrowSpec extends ArrowSpec {
  run: number
}

/**
 * how far along its edge, from the edge's first node, a wedge sits (SPEC v9 Q11): near the end, so that on a short
 * edge it stays clear of the side arrow at the middle
 */
const WEDGE_AT = 0.15
/** an edge whose chord is shorter than this, in metres, has no wedge: its overhang stays on the card */
const WEDGE_MIN_CHORD = 1.5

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
 * Where edge i's eave line is, `along` metres from the edge's first node: that point of the drawn edge pushed
 * straight out by the edge's reach from the DRAWN line, and the way out there. The reach is the overhang past the
 * face it is measured from: a flat roof's `support` (`edgeSupports`); a pitched edge's outer face as the roof is really
 * built on `faces` (builtFaces, effectiveOuters; a cone's largest: SPEC R2 rules P2, P4, P6, P8), never a flat support;
 * left out, a plain wall's face.
 */
function eavePoint(roof: RoofShape, i: number, along: number, support?: number, faces?: readonly EdgeFace[]): { x: number; z: number; out: Vec2 } {
  const foot = curvePointAt(edgeOf(roof.nodes, roof.bulges, i), along)
  const out = outwardAt(roof, i, along)
  const style = drawnStyle(roof)
  const face = style === 'flat' ? support : style === 'cone' ? (faces ? coneSupport(faces) : undefined) : effectiveOuters(roof.nodes, builtFaces(roof, faces))?.[i]
  const reach = reachFromOutline(roof.overhangs[i] ?? 0, face)
  return { x: foot.x + out.x * reach, z: foot.z + out.z * reach, out }
}

/**
 * A gable's frame as it is built (SPEC R2 rules P1, P8): on its face outline, the drawn nodes themselves when no edge
 * moves or it falls back. Its reach past a line of it is `reachFromOutline(overhang)`, never the drawn line's reach.
 */
const builtFrame = (roof: RoofShape, base: number, faces?: readonly EdgeFace[]) =>
  gableFrame(faceOutline(roof.nodes, builtFaces(roof, faces)), roof.pitchDeg, roof.ridgeAlongFirstEdge, base)

/**
 * How high the roof's outer edge is over the point (x, z) of its eave line: a flat roof's is the top of the slab,
 * a cone's its base, a gable's the top of its slope, which falls from the ridge at that slope's own pitch (so an
 * eave is level, and an end's rake is not). A shed's, butterfly's or hip's is the top of the slope face it is on (v15).
 * `out` is the way out of the roof there.
 */
function eaveHeight(roof: RoofShape, base: number, x: number, z: number, out: Vec2, faces?: readonly EdgeFace[]): number {
  const style = drawnStyle(roof)
  if (style === 'shed' || style === 'butterfly' || style === 'hip' || style === 'mansard') return pitchedEaveHeight(roof, base, { x, z }, out, faces)
  if (style !== 'gable') return style === 'flat' ? base + roof.slabThickness : base
  const frame = builtFrame(roof, base, faces)
  const { ridgeAcross, ridgeHeight } = gableProfile(frame.halfAcross, roof.pitchDeg, roof.pitchDegB)
  const across = (x - frame.centre.x) * frame.across.x + (z - frame.centre.z) * frame.across.z
  const pitch = across < ridgeAcross ? roof.pitchDeg : roof.pitchDegB
  return base + ridgeHeight - Math.abs(across - ridgeAcross) * Math.tan(rad(pitch))
}

/**
 * The top of the slope face under a point of the eave line, found a hair in from it, straight back in (against `out`).
 * Not towards the roof's middle: on an L's inner corner edge the middle lies off to the side, past the eave line, and
 * the hair stepped that way left the roof, so the arrow took the first face's height (v26).
 */
function pitchedEaveHeight(roof: RoofShape, base: number, p: Vec2, out: Vec2, walls?: readonly EdgeFace[]): number {
  const faces = pitchedPiecesOf(roof, base - roof.baseOffset, walls)?.faces ?? []
  const inside = { x: p.x - out.x * 1e-4, z: p.z - out.z * 1e-4 }
  const face = faces.find((f) => pointInPolygon(inside, f.polygon)) ?? faces[0]
  return face ? faceTop(face, p) : base
}

/**
 * Edge i's side arrow, where the v7 overhang arrow stood: at the middle of the edge's eave line (an arc edge's
 * arc middle, pushed out), outside the roof and at the eave, pointing straight out. A gable's end has it at the
 * outer middle of the rake, the ridge's end. It is not on the drawn edge (that is `reach` inside it, under the
 * roof's surface), but pulling it moves that edge. `base` is the roof's base in the house; `support`, for a flat
 * roof, how far out the face of what holds the edge up lies (`edgeSupports`); `faces`, for a pitched roof, the wall
 * faces it is built on (`pitchedEdgeFaces`). Null for an edge with no length.
 */
export function sideArrow(roof: RoofShape, index: number, base: number, support?: number, faces?: readonly EdgeFace[]): ArrowSpec | null {
  if (chordOf(roof, index) === 0) return null
  const edge = edgeOf(roof.nodes, roof.bulges, index)
  const { x, z, out } = eavePoint(roof, index, curveLength(edge) / 2, support, faces)
  const direction = clean({ x: out.x, y: 0, z: out.z })
  if (drawnStyle(roof) === 'gable') {
    const frame = builtFrame(roof, base, faces)
    const slot = gableEdgeSlot(frame, edge.a, edge.b)
    if (slot.kind === 'end') {
      // An end's outer middle is the ridge's end, which the ridge may have slid off the centre line. The frame is the
      // face outline's, so the end's reach past it is the face outline's too (R2: never the drawn line's on top).
      const { ridgeAcross, ridgeHeight } = gableProfile(frame.halfAcross, roof.pitchDeg, roof.pitchDegB)
      const along = (slot.side === 0 ? -1 : 1) * (frame.halfAlong + reachFromOutline(roof.overhangs[index] ?? 0))
      const at = {
        x: frame.centre.x + frame.axis.x * along + frame.across.x * ridgeAcross,
        y: base + ridgeHeight,
        z: frame.centre.z + frame.axis.z * along + frame.across.z * ridgeAcross,
      }
      return { at: clean(at), direction }
    }
  }
  return { at: clean({ x, y: eaveHeight(roof, base, x, z, out, faces), z }), direction }
}

/**
 * Edge i's overhang wedge: on the same eave line as the side arrow, 15% of the way along it from the edge's
 * first node (of its arc's length on a curve), pointing straight out, so it is clear of the arrow's
 * place at the middle. On a gable it stands on the slope's top edge, an eave or an end's rake, at that edge's
 * height there. Null for an edge with no length, and for an edge whose chord is under WEDGE_MIN_CHORD (a cone's
 * edge 0 keeps its wedge).
 */
export function wedgeArrow(roof: RoofShape, index: number, base: number, support?: number, faces?: readonly EdgeFace[]): ArrowSpec | null {
  const chord = chordOf(roof, index)
  if (chord === 0 || (drawnStyle(roof) !== 'cone' && chord < WEDGE_MIN_CHORD)) return null
  const { x, z, out } = eavePoint(roof, index, curveLength(edgeOf(roof.nodes, roof.bulges, index)) * WEDGE_AT, support, faces)
  return { at: clean({ x, y: eaveHeight(roof, base, x, z, out, faces), z }), direction: clean({ x: out.x, y: 0, z: out.z }) }
}

/** A gable's top arrow: over the middle of its ridge, which sits off the roof's middle when the slopes differ, pointing up. */
export function ridgeArrow(roof: RoofShape, base: number, faces?: readonly EdgeFace[]): ArrowSpec | null {
  if (drawnStyle(roof) !== 'gable') return null
  const frame = builtFrame(roof, base, faces)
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
 * the pointer. Held to pitchShiftRange, which is what stops the pull. The ridge is the one built on the wall faces.
 */
export function pitchShiftAfterDrag(roof: RoofShape, rise: number, faces?: readonly EdgeFace[]): number {
  const { halfAcross } = builtFrame(roof, 0, faces)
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

/**
 * A cone's apex arrow: at the tip, pointing up; `run` is the cone's radius at its base, out to the largest outer
 * wall face of its arcs and its overhang past that (SPEC R2 rule P6). Null for any other roof.
 */
export function apexArrow(roof: RoofShape, base: number, faces?: readonly EdgeFace[]): PitchArrowSpec | null {
  const circle = drawnStyle(roof) === 'cone' ? circleOf(roof.nodes, roof.bulges) : null
  if (!circle) return null
  const run = circle.radius + reachFromOutline(Math.max(...roof.overhangs), coneSupport(faces))
  return {
    at: { x: circle.center.x, y: base + run * Math.tan(rad(roof.pitchDeg)), z: circle.center.z },
    direction: { x: 0, y: 1, z: 0 },
    run,
  }
}

/**
 * A cone's radius arrow: on its drawn circle, at the base, pointing out, straight across from its wedge: as
 * far from it as the circle allows. Null for any other roof.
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

/** how far along its edge, from the edge's first node, the arrow for the height above the walls stands: at the other end from the wedge */
const ABOVE_AT = 0.85
/** and how far out from the eave, metres: beside the roof, where it is seen from above too */
const ABOVE_OUT = 0.3

/**
 * v57 (SPEC v57 rule 16): how high the roof stands above its walls: an arrow beside its lowest eave (a gable's ends climb), on the
 * longest edge of those. Under the roof's middle when every edge is stopped at a taller wall. `supports` and `faces` as sideArrow's.
 */
export function aboveArrow(roof: RoofShape, base: number, supports?: readonly number[], faces?: readonly EdgeFace[]): ArrowSpec {
  const cone = drawnStyle(roof) === 'cone'
  let best: { at: Point3; chord: number } | null = null
  roof.nodes.forEach((_, i) => {
    const chord = chordOf(roof, i)
    if (chord === 0 || (!cone && faces?.[i]?.stop !== undefined)) return
    const { x, z, out } = eavePoint(roof, i, curveLength(edgeOf(roof.nodes, roof.bulges, i)) * ABOVE_AT, supports?.[i], faces)
    const y = eaveHeight(roof, base, x, z, out, faces)
    if (best && (y > best.at.y + 1e-6 || (y > best.at.y - 1e-6 && chord <= best.chord + 1e-6))) return
    best = { at: clean({ x: x + out.x * ABOVE_OUT, y, z: z + out.z * ABOVE_OUT }), chord }
  })
  return { at: (best as { at: Point3 } | null)?.at ?? baseArrow(roof, base).at, direction: { x: 0, y: 1, z: 0 } }
}

/** On top of a flat slab at its middle, pointing up. Flat roofs only. */
export function thicknessArrow(roof: RoofShape, base: number): ArrowSpec | null {
  if (roof.style !== 'flat') return null
  const middle = centreOf(roof)
  return { at: { x: middle.x, y: base + roof.slabThickness, z: middle.z }, direction: { x: 0, y: 1, z: 0 } }
}
