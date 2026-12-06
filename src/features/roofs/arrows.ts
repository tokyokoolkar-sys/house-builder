// Where the arrows of a selected roof sit and which way they point (SPEC v7 Q2, Q13–Q15). Pure:
// the components draw them, and the roof's own geometry says where its eaves and ridge are.
import { signedArea } from '../../core/geometry'
import type { RoofShape, Vec2 } from '../../core/types'
import type { Point3 } from '../../scene/arrowMath'
import { curveLength, curvePointAt } from '../walls'
import { gableEdgeSlot, gableFrame } from './geometry'
import { circleOf, edgeOf, sampleOutline } from './outline'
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

const rad = (deg: number) => (deg * Math.PI) / 180
/** never -0: it would show up in comparisons and in labels */
const clean = (p: Point3): Point3 => ({ x: p.x + 0, y: p.y + 0, z: p.z + 0 })

/** One overhang arrow per edge, whatever the style. */
export const overhangArrowCount = (roof: RoofShape): number => roof.nodes.length

/** The outward unit normal of edge i's chord, which an arc at its middle shares. */
function outward(roof: RoofShape, i: number): Vec2 {
  const { a, b } = edgeOf(roof.nodes, roof.bulges, i)
  const chord = Math.hypot(b.x - a.x, b.z - a.z)
  const winding = signedArea(sampleOutline(roof.nodes, roof.bulges)) > 0 ? 1 : -1
  return { x: (winding * (b.z - a.z)) / chord, z: (-winding * (b.x - a.x)) / chord }
}

/** The middle of a roof's outline, on the ground plane: a cone's centre, else the mean of its points. */
function centreOf(roof: RoofShape): Vec2 {
  const circle = drawnStyle(roof) === 'cone' ? circleOf(roof.nodes, roof.bulges) : null
  if (circle) return circle.center
  const n = roof.nodes.length
  return { x: roof.nodes.reduce((sum, p) => sum + p.x, 0) / n, z: roof.nodes.reduce((sum, p) => sum + p.z, 0) / n }
}

/**
 * Edge i's overhang arrow: at the middle of the edge's eave line (an arc edge's arc middle, pushed
 * out), pointing straight out. `base` is the roof's base in the house; `support`, for a flat roof, how
 * far out the face of what holds the edge up lies (`edgeSupports`). Null for an edge with no length.
 */
export function overhangArrow(roof: RoofShape, index: number, base: number, support?: number): ArrowSpec | null {
  const edge = edgeOf(roof.nodes, roof.bulges, index)
  if (Math.hypot(edge.b.x - edge.a.x, edge.b.z - edge.a.z) === 0) return null
  const out = outward(roof, index)
  const reach = reachFromOutline(roof.overhangs[index] ?? 0, drawnStyle(roof) === 'flat' ? support : undefined)
  const middle = curvePointAt(edge, curveLength(edge) / 2)
  const direction = clean({ x: out.x, y: 0, z: out.z })
  const flatAt = { x: middle.x + out.x * reach, z: middle.z + out.z * reach }
  const style = drawnStyle(roof)

  if (style === 'gable') {
    const frame = gableFrame(roof.nodes, roof.pitchDeg, roof.ridgeAlongFirstEdge, base)
    const { ridgeAcross, ridgeHeight } = gableProfile(frame.halfAcross, roof.pitchDeg, roof.pitchDegB)
    const top = base + ridgeHeight
    const slot = gableEdgeSlot(frame, edge.a, edge.b)
    if (slot.kind === 'end') {
      // An end's outer middle is the ridge's end, which the ridge may have slid off the centre line.
      const along = (slot.side === 0 ? -1 : 1) * (frame.halfAlong + reach)
      const at = {
        x: frame.centre.x + frame.axis.x * along + frame.across.x * ridgeAcross,
        y: top,
        z: frame.centre.z + frame.axis.z * along + frame.across.z * ridgeAcross,
      }
      return { at: clean(at), direction }
    }
    const s = slot.side === 0 ? -1 : 1
    const pitch = slot.side === 0 ? roof.pitchDeg : roof.pitchDegB
    // The eave dips below the ridge by this slope's run, from the ridge out to the eave.
    const run = frame.halfAcross + reach - s * ridgeAcross
    return { at: clean({ x: flatAt.x, y: top - run * Math.tan(rad(pitch)), z: flatAt.z }), direction }
  }
  // A flat roof's edge is the top of its slab; a cone's, on its base.
  const y = style === 'flat' ? base + roof.slabThickness : base
  return { at: clean({ x: flatAt.x, y, z: flatAt.z }), direction }
}

/**
 * A gable slope's pitch arrow: on the slope's top halfway from its eave up to the ridge, pointing up
 * the slope. `side` 0 is slope A (the `-across` side), 1 is slope B. Null unless the roof is drawn as a gable.
 */
export function gablePitchArrow(roof: RoofShape, base: number, side: 0 | 1): PitchArrowSpec | null {
  if (drawnStyle(roof) !== 'gable') return null
  const frame = gableFrame(roof.nodes, roof.pitchDeg, roof.ridgeAlongFirstEdge, base)
  const { ridgeAcross, ridgeHeight } = gableProfile(frame.halfAcross, roof.pitchDeg, roof.pitchDegB)
  const s = side === 0 ? -1 : 1
  const pitch = rad(side === 0 ? roof.pitchDeg : roof.pitchDegB)
  const eave = s * (frame.halfAcross + reachFromOutline(eaveOverhang(roof, frame, side)))
  const middle = (ridgeAcross + eave) / 2
  const run = Math.abs(ridgeAcross - eave) / 2
  const at = {
    x: frame.centre.x + frame.across.x * middle,
    y: base + ridgeHeight - run * Math.tan(pitch),
    z: frame.centre.z + frame.across.z * middle,
  }
  // Up the slope is toward the ridge, which is the other way from the eave's side.
  const direction = {
    x: frame.across.x * -s * Math.cos(pitch),
    y: Math.sin(pitch),
    z: frame.across.z * -s * Math.cos(pitch),
  }
  return { at: clean(at), direction: clean(direction), run }
}

/** The overhang of the eave on one side of a gable, found from the frame, not the order of the points. */
function eaveOverhang(roof: RoofShape, frame: ReturnType<typeof gableFrame>, side: 0 | 1): number {
  const index = roof.nodes.findIndex((a, i) => {
    const slot = gableEdgeSlot(frame, a, roof.nodes[(i + 1) % roof.nodes.length])
    return slot.kind === 'eave' && slot.side === side
  })
  return roof.overhangs[index] ?? Math.max(0, ...roof.overhangs)
}

/**
 * The pitch, in degrees, a pull of `along` metres up a slope's arrow asks for: the arrow's tail, `run`
 * metres from the eave it pivots on, follows the pointer's height. Not held to the pitch range: the
 * arrow's own rule does that.
 */
export function pitchAfterDrag(run: number, startDeg: number, along: number): number {
  const start = rad(startDeg)
  const tan = Math.tan(start) + (along * Math.sin(start)) / run
  return (Math.atan(tan) * 180) / Math.PI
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
