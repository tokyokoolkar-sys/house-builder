// Where a roof's surfaces are straight above a plan point: the upper surface and the underside. "Up to roof" walls,
// the walker and Measure read these. Each style's numbers come from the same functions roofGeometry builds it with
// (the level top, the base offset, the gable frame and profile, the edge supports), so the two cannot drift apart.
import { hasLevelAbove, levelTop } from '../../core/levels'
import { pointInPolygon } from '../../core/geometry'
import type { HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { gableFrame, gableOverhangs } from './geometry'
import { edgeSupports } from './edgeSupports'
import { circleOf, offsetOutline } from './outline'
import { drawnStyle, gableProfile, HUNG_ROOF_PROUD, reachFromOutline, SLOPE_THICKNESS } from './roofGeometry'

/** Metres above the ground: the roof's upper surface and its underside, straight above a point. */
export interface RoofSurface {
  top: number
  under: number
}

/**
 * The roof's surfaces above `p`, or null when `p` is outside the roof's outline (overhang included). The base is the
 * level top plus the roof's base offset, and a flat roof with a level above it hangs (its edge reaches HUNG_ROOF_PROUD
 * further), as RoofMeshes builds it. A hip, shed or butterfly roof reads as a gable until track F adds its own.
 */
export function roofSurfaceAt(doc: HouseDoc, roof: RoofShape, p: Vec2): RoofSurface | null {
  const base = levelTop(doc, roof.levelId) + roof.baseOffset
  const style = drawnStyle(roof)
  if (style === 'cone') return coneSurface(roof, base, p)
  if (style === 'gable') return gableSurface(roof, base, p)
  return flatSurface(doc, roof, base, p)
}

/** A flat slab: its top is its thickness above the base, its underside the base. */
function flatSurface(doc: HouseDoc, roof: RoofShape, base: number, p: Vec2): RoofSurface | null {
  const supports = edgeSupports(doc, roof)
  const proud = hasLevelAbove(doc, roof.levelId) ? HUNG_ROOF_PROUD : 0
  const outline = offsetOutline(roof.nodes, roof.bulges, roof.overhangs.map((overhang, i) => reachFromOutline(overhang, supports[i]) + proud))
  if (outline.length < 3 || !pointInPolygon(p, outline)) return null
  return { top: base + roof.slabThickness, under: base }
}

/**
 * Two slopes meeting at the ridge. Each is a thin slab, SLOPE_THICKNESS across its face, so the two overlap by that
 * thickness at the ridge and the slab's edges reach past its own eave and ridge. Straight down, the roof's top is the
 * highest of the slabs over the point and its underside the lowest: what a ray from above meets first and last.
 */
function gableSurface(roof: RoofShape, base: number, p: Vec2): RoofSurface | null {
  const frame = gableFrame(roof.nodes, roof.pitchDeg, roof.ridgeAlongFirstEdge, base)
  const { centre, axis, across, halfAlong, halfAcross } = frame
  const sides = gableOverhangs(roof.nodes, frame, roof.overhangs)
  const { ridgeAcross, ridgeHeight: ridgeAbove } = gableProfile(halfAcross, roof.pitchDeg, roof.pitchDegB)
  const ridgeHeight = base + ridgeAbove
  const dx = p.x - centre.x
  const dz = p.z - centre.z
  const along = dx * axis.x + dz * axis.z
  const u = dx * across.x + dz * across.z
  const reachAlong = sides.ends.map((overhang) => halfAlong + reachFromOutline(overhang))
  if (along < -reachAlong[0] || along > reachAlong[1]) return null
  const slopes: [-1 | 1, number, number][] = [
    [-1, roof.pitchDeg, halfAcross + reachFromOutline(sides.eaves[0])],
    [1, roof.pitchDegB, halfAcross + reachFromOutline(sides.eaves[1])],
  ]
  const spans = slopes
    .map(([sign, pitchDeg, reach]) => sectionSpan(slopeSection(sign, pitchDeg, reach, ridgeAcross, ridgeHeight), u))
    .filter((span): span is [number, number] => span !== null)
  if (spans.length === 0) return null
  return { top: Math.max(...spans.map(([, high]) => high)), under: Math.min(...spans.map(([low]) => low)) }
}

/**
 * One slope's slab across the roof, as [across, height] corners in order round: the eave top, the ridge top, the ridge
 * bottom and the eave bottom. `sign` is -1 for slope A (the -across side). The bottom corners sit SLOPE_THICKNESS
 * across and SLOPE_THICKNESS cos(pitch) down from the top ones, as gablePieces builds them.
 */
function slopeSection(sign: -1 | 1, pitchDeg: number, reach: number, ridgeAcross: number, ridgeHeight: number): [number, number][] {
  const pitch = (pitchDeg * Math.PI) / 180
  const across = SLOPE_THICKNESS * Math.sin(pitch)
  const down = SLOPE_THICKNESS * Math.cos(pitch)
  const eaveAcross = sign * reach
  const eaveHeight = ridgeHeight - (reach - sign * ridgeAcross) * Math.tan(pitch)
  return [
    [eaveAcross, eaveHeight],
    [ridgeAcross, ridgeHeight],
    [ridgeAcross - sign * across, ridgeHeight - down],
    [eaveAcross - sign * across, eaveHeight - down],
  ]
}

/** The lowest and highest heights where a vertical line at `across` meets a convex section, or null if it misses it. */
function sectionSpan(section: [number, number][], across: number): [number, number] | null {
  const heights: number[] = []
  section.forEach(([a0, h0], i) => {
    const [a1, h1] = section[(i + 1) % section.length]
    if (a0 === a1) {
      if (across === a0) heights.push(h0, h1)
    } else if ((across - a0) * (across - a1) <= 0) {
      heights.push(h0 + ((across - a0) * (h1 - h0)) / (a1 - a0))
    }
  })
  return heights.length > 0 ? [Math.min(...heights), Math.max(...heights)] : null
}

/** A cone: its apex over the centre, falling to the outline's circle at the base; its underside is the base disc. */
function coneSurface(roof: RoofShape, base: number, p: Vec2): RoofSurface | null {
  const circle = circleOf(roof.nodes, roof.bulges)
  if (!circle) return null
  const radius = circle.radius + reachFromOutline(Math.max(...roof.overhangs))
  const height = radius * Math.tan((roof.pitchDeg * Math.PI) / 180)
  const distance = Math.hypot(p.x - circle.center.x, p.z - circle.center.z)
  if (distance > radius) return null
  return { top: base + height * (1 - distance / radius), under: base }
}
