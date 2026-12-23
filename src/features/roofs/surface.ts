// Where a roof's surfaces are straight above a plan point: the upper surface and the underside. "Up to roof" walls,
// the walker and Measure read these. Each style's numbers come from the same functions roofGeometry builds it with
// (the level top, the base offset, the gable frame and profile, the edge supports), so the two cannot drift apart. R2: a
// pitched roof is read off its face outline, from the walls under its edges (pitchedEdgeFaces), as RoofMeshes builds it.
import { hasLevelAbove, levelTop } from '../../core/levels'
import { pointInPolygon } from '../../core/geometry'
import type { HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { coneLeft, inLoops } from './coneCells'
import { gableFrame, gableOverhangs } from './geometry'
import { edgeSupports, flatCornerWalls, type EdgeFace } from './edgeSupports'
import { pitchedEdgeFaces } from './pitchedFaces'
import { circleOf, faceOutline, flatOutline, type FlatReach } from './outline'
import { drawnRoof } from './smoothPoints'
import { roofCover, roundSlab, roundSlabDetail, roundsSlab } from '../floors/roundness'
import type { RoundedArc } from '../floors/roundCorners'
import { faceTop } from './pitched'
import { asBuilt, builtFaces, coneSupport, drawnCone, drawnStyle, gableProfile, HUNG_ROOF_PROUD, pitchedPiecesOf, plumbEaves, reachFromOutline, SLOPE_THICKNESS } from './roofGeometry'
import { partsOnly, stopBands, type StopBand } from './stopBands'
import { faceUnder, roofFaces, type RoofFace } from './dormers'

/** Metres above the ground: the roof's upper surface and its underside, straight above a point. */
export interface RoofSurface {
  top: number
  under: number
}

/**
 * The roof's surfaces above `p`, or null when `p` is outside the roof's outline (overhang included). The base is the
 * level top plus the roof's base offset, and a flat roof with a level above it hangs (its edge reaches HUNG_ROOF_PROUD
 * further), as RoofMeshes builds it. A shed, butterfly or hip roof reads off the slope faces it is built from (v15).
 */
export function roofSurfaceAt(doc: HouseDoc, roof: RoofShape, p: Vec2): RoofSurface | null {
  return roofSurfaces(doc, roof)(p)
}

/**
 * v17: the plane face of the roof under a plan point (SPEC v17 rule 12): its plane, the way down it on the plan and its
 * outline. Null off the roof, on a crease (where two faces meet), and on a flat roof or a cone. A mansard's faces are
 * two planes each, below and above the break. Dormers are not faces: they stand on them.
 */
export function roofFaceAt(doc: HouseDoc, roof: RoofShape, p: Vec2): RoofFace | null {
  return faceUnder(roofFaces(roof, levelTop(doc, roof.levelId), pitchedFaces(doc, roof)), p)
}

/**
 * roofSurfaceAt for one roof at many points: what does not depend on the point (a hip's skeleton, say) is worked out
 * once. The walker samples a pitched roof's surfaces this way (v15).
 */
export function roofSurfaces(doc: HouseDoc, roof: RoofShape): (p: Vec2) => RoofSurface | null {
  const base = levelTop(doc, roof.levelId) + roof.baseOffset
  const style = drawnStyle(roof)
  if (style === 'flat') return (p) => flatSurface(doc, roof, base, p)
  const faces = pitchedEdgeFaces(doc, roof)
  const built = asBuilt(roof, faces)
  if (style === 'cone') {
    // v51 (SPEC v51 rule 15): what taller walls leave of it, the very outlines its mesh is built on.
    const form = faces[0]?.cuts ? drawnCone(roof, levelTop(doc, roof.levelId), faces) : null
    const left = form && coneLeft(form.ring, form.cuts)
    return (p) => (left && !inLoops(p, left) ? null : coneSurface(built, base, p, faces))
  }
  if (style === 'gable') {
    const onFaces = onFaceOutline(built, faces)
    const [on, gone] = [builtFaces(built, faces), partBands(built, faces)]
    return (p) => (gone.some((band) => pointInPolygon(p, band)) ? null : gableSurface(onFaces, base, p, on))
  }
  const pieces = pitchedPiecesOf(roof, levelTop(doc, roof.levelId), faces)
  return (p) => pitchedSurface(pieces, p)
}

/** The faces of the walls under a pitched roof's edges; none for a flat roof, which reads edgeSupports instead. */
const pitchedFaces = (doc: HouseDoc, roof: RoofShape): EdgeFace[] | undefined => (drawnStyle(roof) === 'flat' ? undefined : pitchedEdgeFaces(doc, roof))

/** A gable as built on its face outline (SPEC R2 rules P1, P8): the very roof when no edge moves or it falls back. */
function onFaceOutline(roof: RoofShape, faces?: readonly EdgeFace[]): RoofShape {
  const nodes = faceOutline(roof.nodes, builtFaces(roof, faces))
  return nodes === roof.nodes ? roof : { ...roof, nodes }
}

/** v51 (SPEC v51 rule 14): what taller walls along part of a gable's edges take out of it. */
const partBands = (built: RoofShape, faces?: readonly EdgeFace[]): StopBand[] => stopBands(built.nodes, built.overhangs, partsOnly(faces))

/** A shed, butterfly or hip: the slope face over the point, its top on the face's plane and its underside `drop` below. */
function pitchedSurface(pieces: ReturnType<typeof pitchedPiecesOf>, p: Vec2): RoofSurface | null {
  if (!pieces) return null
  let found: RoofSurface | null = null
  for (const face of pieces.faces) {
    if (!pointInPolygon(p, face.polygon)) continue
    const high = faceTop(face, p)
    found = found ? { top: Math.max(found.top, high), under: Math.min(found.under, high - face.drop) } : { top: high, under: high - face.drop }
  }
  return found
}

/**
 * Where along the line from a to b (as fractions, 0 to 1, ends included, in order) the roof's underside may bend or
 * the roof may start or stop: between two of these it is one straight line, or none. A wall "up to roof" samples its
 * top at these (SPEC v15 rule 17), so its top is exact.
 */
export function roofCreases(doc: HouseDoc, drawnRoof: RoofShape, a: Vec2, b: Vec2): number[] {
  const style = drawnStyle(drawnRoof)
  const base = levelTop(doc, drawnRoof.levelId) + drawnRoof.baseOffset
  const found = [0, 1]
  const faces = pitchedFaces(doc, drawnRoof)
  const roof = asBuilt(drawnRoof, faces)
  const d = { x: b.x - a.x, z: b.z - a.z }
  const cross = (u: Vec2, v: Vec2) => u.x * v.z - u.z * v.x
  // Where the line crosses a side of a face, or a straight line `normal·x = value`.
  const side = (p: Vec2, q: Vec2) => {
    const e = { x: q.x - p.x, z: q.z - p.z }
    const den = cross(d, e)
    if (Math.abs(den) < 1e-12) return
    const ap = { x: p.x - a.x, z: p.z - a.z }
    const t = cross(ap, e) / den
    const u = cross(ap, d) / den
    if (u >= -1e-9 && u <= 1 + 1e-9) found.push(t)
  }
  const line = (normal: Vec2, value: number) => {
    const [da, db] = [normal.x * a.x + normal.z * a.z - value, normal.x * b.x + normal.z * b.z - value]
    if (da !== db) found.push(da / (da - db))
  }
  if (style === 'gable') {
    const nodes = faceOutline(roof.nodes, builtFaces(roof, faces))
    const frame = gableFrame(nodes, roof.pitchDeg, roof.ridgeAlongFirstEdge, base)
    const { centre, axis, across, halfAlong, halfAcross } = frame
    const sides = gableOverhangs(nodes, frame, roof.overhangs)
    const { ridgeAcross, ridgeHeight } = gableProfile(halfAcross, roof.pitchDeg, roof.pitchDegB)
    const plumb = plumbEaves(nodes, frame, builtFaces(roof, faces))
    const sections = [
      slopeSection(-1, roof.pitchDeg, halfAcross + reachFromOutline(sides.eaves[0]), ridgeAcross, base + ridgeHeight, plumb[0]),
      slopeSection(1, roof.pitchDegB, halfAcross + reachFromOutline(sides.eaves[1]), ridgeAcross, base + ridgeHeight, plumb[1]),
    ]
    for (const band of partBands(roof, faces)) band.forEach((p, i) => side(p, band[(i + 1) % band.length]))
    // Across the roof the slabs' sections bend at their corners and where their outlines cross.
    const acrossAt = new Set<number>(sections.flat().map(([u]) => u))
    const edges = sections.flatMap((section) => section.map((p, i) => [p, section[(i + 1) % section.length]] as const))
    for (const [[u0, h0], [u1, h1]] of edges) {
      for (const [[w0, k0], [w1, k1]] of edges) {
        const den = (u1 - u0) * (k1 - k0) - (h1 - h0) * (w1 - w0)
        if (Math.abs(den) < 1e-12) continue
        const t = ((w0 - u0) * (k1 - k0) - (k0 - h0) * (w1 - w0)) / den
        const s = ((w0 - u0) * (h1 - h0) - (k0 - h0) * (u1 - u0)) / den
        if (t >= 0 && t <= 1 && s >= 0 && s <= 1) acrossAt.add(u0 + (u1 - u0) * t)
      }
    }
    const offset = centre.x * across.x + centre.z * across.z
    for (const u of acrossAt) line(across, offset + u)
    const reachAlong = sides.ends.map((overhang) => halfAlong + reachFromOutline(overhang))
    const along0 = centre.x * axis.x + centre.z * axis.z
    line(axis, along0 - reachAlong[0])
    line(axis, along0 + reachAlong[1])
  } else if (style === 'cone') {
    const circle = circleOf(roof.nodes, roof.bulges)
    if (circle) {
      const radius = circle.radius + reachFromOutline(Math.max(...roof.overhangs), coneSupport(faces))
      const f = { x: a.x - circle.center.x, z: a.z - circle.center.z }
      const [qa, qb, qc] = [d.x * d.x + d.z * d.z, 2 * (f.x * d.x + f.z * d.z), f.x * f.x + f.z * f.z - radius * radius]
      const disc = qb * qb - 4 * qa * qc
      if (qa > 0 && disc > 0) found.push((-qb - Math.sqrt(disc)) / (2 * qa), (-qb + Math.sqrt(disc)) / (2 * qa))
      // The cone's underside is its flat base disc: nothing bends inside it. v51: it ends where taller walls take it.
      for (const cut of faces?.[0]?.cuts ?? []) cut.forEach((p, i) => side(p, cut[(i + 1) % cut.length]))
    }
  } else if (style !== 'flat') {
    for (const face of pitchedPiecesOf(roof, levelTop(doc, roof.levelId), faces)?.faces ?? []) {
      face.polygon.forEach((p, i) => side(p, face.polygon[(i + 1) % face.polygon.length]))
    }
  }
  const inside = found.filter((t) => t >= 0 && t <= 1).sort((p, q) => p - q)
  return inside.filter((t, i) => i === 0 || t - inside[i - 1] > 1e-9)
}

/**
 * A flat roof's outline on the plan as RoofMeshes draws it: its nodes pushed out by each edge's overhang (from the face
 * of what holds the edge up), and by HUNG_ROOF_PROUD more when a level stands on it. The walker stands on it (v15).
 * R3 corners: a sharp corner on walls covers the walls' corner (flatOutline, flatCornerWalls).
 */
export function flatRoofOutline(doc: HouseDoc, roof: RoofShape): Vec2[] {
  // v46 (SPEC v46 rule 6): its curves through Smooth points worked out first, so supports and corners index alike.
  const drawn = drawnRoof(roof)
  const slab = flatOutline(drawn.nodes, drawn.bulges, drawn.overhangs, flatReachOf(doc, drawn))
  // v46 (SPEC v46 rules 18-20): with Smooth blend on, its corners rounded, as RoofMeshes draws it.
  return roundsSlab(roof) ? roundSlab(roof, slab, roofCover(doc, roof)) : slab
}

/** v46 (SPEC v46 rule 24): the arcs that round a flat roof's slab (flatRoofOutline): none unless it rounds. */
export function slabArcs(doc: HouseDoc, roof: RoofShape): RoundedArc[] {
  return roundsSlab(roof) ? flatRoofSlab(doc, roof).arcs : []
}

/**
 * v48: a flat roof's slab outline (flatRoofOutline), the arcs that round it (slabArcs) and what holds each edge up
 * (edgeSupports, of the roof as drawn), worked out once.
 */
export function flatRoofSlab(doc: HouseDoc, roof: RoofShape): { ring: Vec2[]; arcs: RoundedArc[]; supports: number[] } {
  const drawn = drawnRoof(roof)
  const reach = flatReachOf(doc, drawn)
  const slab = flatOutline(drawn.nodes, drawn.bulges, drawn.overhangs, reach)
  const { ring, arcs } = roundsSlab(roof) ? roundSlabDetail(roof, slab, roofCover(doc, roof)) : { ring: slab, arcs: [] }
  return { ring, arcs, supports: reach.supports }
}

/**
 * What a flat roof's slab is pushed out by besides its overhangs (flatOutline), as the doc has it; its parapet edge decides
 * its corners with the same. v46: given the roof as drawn (drawnRoof) wherever it may have Smooth points.
 */
export function flatReachOf(doc: HouseDoc, roof: RoofShape): FlatReach & { supports: number[] } {
  const supports = edgeSupports(doc, roof)
  const proud = hasLevelAbove(doc, roof.levelId) ? HUNG_ROOF_PROUD : 0
  return { supports, proud, corners: flatCornerWalls(doc, roof) }
}

/** A flat slab: its top is its thickness above the base, its underside the base. */
function flatSurface(doc: HouseDoc, roof: RoofShape, base: number, p: Vec2): RoofSurface | null {
  const outline = flatRoofOutline(doc, roof)
  if (outline.length < 3 || !pointInPolygon(p, outline)) return null
  return { top: base + roof.slabThickness, under: base }
}

/**
 * Two slopes meeting at the ridge. Each is a thin slab, SLOPE_THICKNESS across its face, so the two overlap by that
 * thickness at the ridge and the slab's edges reach past its own eave and ridge. Straight down, the roof's top is the
 * highest of the slabs over the point and its underside the lowest: what a ray from above meets first and last.
 */
function gableSurface(roof: RoofShape, base: number, p: Vec2, faces?: readonly EdgeFace[]): RoofSurface | null {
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
  const plumb = plumbEaves(roof.nodes, frame, faces)
  const slopes: [-1 | 1, number, number, boolean][] = [
    [-1, roof.pitchDeg, halfAcross + reachFromOutline(sides.eaves[0]), plumb[0]],
    [1, roof.pitchDegB, halfAcross + reachFromOutline(sides.eaves[1]), plumb[1]],
  ]
  const spans = slopes
    .map(([sign, pitchDeg, reach, cutPlumb]) => sectionSpan(slopeSection(sign, pitchDeg, reach, ridgeAcross, ridgeHeight, cutPlumb), u))
    .filter((span): span is [number, number] => span !== null)
  if (spans.length === 0) return null
  return { top: Math.max(...spans.map(([, high]) => high)), under: Math.min(...spans.map(([low]) => low)) }
}

/**
 * One slope's slab across the roof, as [across, height] corners in order round: the eave top, the ridge top, the ridge
 * bottom and the eave bottom. `sign` is -1 for slope A (the -across side). The bottom corners sit SLOPE_THICKNESS
 * across and SLOPE_THICKNESS cos(pitch) down from the top ones, as gablePieces builds them; v51: straight under the eave
 * top on an eave cut plumb (plumbEaves).
 */
function slopeSection(sign: -1 | 1, pitchDeg: number, reach: number, ridgeAcross: number, ridgeHeight: number, plumb = false): [number, number][] {
  const pitch = (pitchDeg * Math.PI) / 180
  const across = SLOPE_THICKNESS * Math.sin(pitch)
  const down = SLOPE_THICKNESS * Math.cos(pitch)
  const eaveAcross = sign * reach
  const eaveHeight = ridgeHeight - (reach - sign * ridgeAcross) * Math.tan(pitch)
  return [
    [eaveAcross, eaveHeight],
    [ridgeAcross, ridgeHeight],
    [ridgeAcross - sign * across, ridgeHeight - down],
    plumb ? [eaveAcross, eaveHeight - SLOPE_THICKNESS / Math.cos(pitch)] : [eaveAcross - sign * across, eaveHeight - down],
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
function coneSurface(roof: RoofShape, base: number, p: Vec2, faces?: readonly EdgeFace[]): RoofSurface | null {
  const circle = circleOf(roof.nodes, roof.bulges)
  if (!circle) return null
  const radius = circle.radius + reachFromOutline(Math.max(...roof.overhangs), coneSupport(faces))
  const height = radius * Math.tan((roof.pitchDeg * Math.PI) / 180)
  const distance = Math.hypot(p.x - circle.center.x, p.z - circle.center.z)
  if (distance > radius) return null
  return { top: base + height * (1 - distance / radius), under: base }
}
