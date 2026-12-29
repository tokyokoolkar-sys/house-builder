// Roof meshes as geometry, built from the pure outline and frame.
// The builders work on the x/z plane and lift the result into place; the
// shape-to-world mapping is explained where the slab is turned flat.
import polygonClipping, { type Pair, type Polygon } from 'polygon-clipping'
import { BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Path, Shape, ShapeGeometry, ShapeUtils, Vector2, Vector3 } from 'three'
import { ROOF_OVERHANG, ROOF_SLAB_DEFAULT, WALL_HEIGHT, WALL_THICKNESS } from '../../core/constants'
import { cleaned, clipped } from '../../core/safeClip'
import type { RoofShape, RoofStyle, Vec2 } from '../../core/types'
import { warnOnce } from '../../core/warnOnce'
import { coneCells, coneLeft } from './coneCells'
import { gableEdgeSlot, gableFrame, gableOverhangs, type GableFrame } from './geometry'
import { outlineRunUVs, uprightFaceUVs, type UprightPlace } from '../finishes/uv'
import { isSimplePolygon, signedArea } from '../../core/geometry'
import type { EdgeFace } from './edgeSupports'
import { bandCover, clipFaces, partsOnly, stopBands, type StopBand } from './stopBands'
import { circleOf, effectiveOuters, faceMoves, faceOutline, flatOutline, isStraightRectangle, sampleOutline } from './outline'
import { roundSlab } from '../floors/roundness'
import { butterflyPieces, edgesBySlot, faceTop, hipFits, hipPieces, mansardPieces, shedPieces, type EndPiece, type EndStrip, type PitchedBuild, type PitchedPieces, type SlopeFace } from './pitched'

/** the flat slab's thickness unless a roof says otherwise */
export const FLAT_THICKNESS = ROOF_SLAB_DEFAULT
/** the gable slopes' thickness, measured across the slope */
export const SLOPE_THICKNESS = 0.08
/** how far above the roof's base the preview fill sits, so it does not z-fight the slab */
export const FILL_LIFT = 0.005
/** metres covered by one repeat of the shingle texture */
export const SHINGLE_TILE = 0.5

/** Group indices, so each part of a geometry can take its own material. */
export const SLAB_CAPS = 0
export const SLAB_TRIM = 1
export const GABLE_SLOPES = 0
export const GABLE_ENDS = 1

/** What a roof is built from besides its nodes; left out, it is the v1 roof. */
export type RoofBuild = Partial<Pick<RoofShape, 'bulges' | 'overhangs' | 'pitchDegB' | 'baseOffset' | 'slabThickness' | 'style' | 'smoothBlend' | 'roundness'>> & {
  /**
   * v15: the plan lines of the "up to roof" walls of the roof's level (raisedRuns): an end of the roof they run
   * along is left to them (SPEC v15 rule 19). Left out, none.
   */
  raised?: readonly RaisedRun[]
  /** the level top the roof sits on, in the house; a roof on the ground floor sits on the wall top */
  top?: number
  /** flat only: metres the edge reaches past the overhang, to keep it out of a wall face's plane */
  proud?: number
  /**
   * flat only: per edge, how far out from the drawn line the face of what holds it up lies
   * (`edgeSupports`). Left out, a wall under every edge.
   */
  supports?: readonly number[]
  /**
   * R3 corners, flat only: per node, the corners of the walls' joined corner there when both its edges stand on walls
   * (`flatCornerWalls`); the slab covers them. Left out, every corner as it always was.
   */
  corners?: readonly (readonly Vec2[] | null)[]
  /**
   * R2, pitched only: per drawn edge, the faces of the wall it is built on (`pitchedEdgeFaces`). The roof is built on
   * its face outline (SPEC R2 rule P1). Left out, a plain wall under every edge: the roof as it always was.
   */
  faces?: readonly EdgeFace[]
  /**
   * v42 (SPEC v42 rule F5), flat only: outlines on the plan where something else is drawn instead (the slabs and floors
   * of the level above at the roof's height, a later flat roof of its level), cut out of the slab. Left out, none.
   */
  cuts?: readonly (readonly Vec2[])[]
  /**
   * v46 (SPEC v46 rule 19), flat only: what the slab's rounded corners keep covered (roofCover: the walls and columns
   * under it). Read only while it rounds (Smooth blend on, stored flat); left out, nothing.
   */
  cover?: readonly (readonly Vec2[])[]
}

/** half a plain wall: an edge's faces when nothing says otherwise */
const HALF_WALL = WALL_THICKNESS / 2

/** Twice the outline's signed area: its sign is the way round it runs. */
const twiceArea = (nodes: readonly Vec2[]): number =>
  nodes.reduce((sum, a, i) => sum + a.x * nodes[(i + 1) % nodes.length].z - nodes[(i + 1) % nodes.length].x * a.z, 0)

/**
 * The faces a pitched roof is really built on (SPEC R2 rules P1, P8), the one place that decides it: `faces` when its
 * face outline can carry its style, none when it cannot (it folds over itself, turns inside out, or a hip's or
 * mansard's has no skeleton), and then the roof is built on its drawn outline as it always was, with a warning. None
 * for a flat roof. The builders, the surfaces, the arrows, the eave supports, Add point, the beams and the dormers all
 * read it, so none of them is built on a face outline the roof itself was not.
 */
export function builtFaces(roof: Pick<RoofShape, 'style' | 'nodes' | 'bulges'>, faces?: readonly EdgeFace[]): readonly EdgeFace[] | undefined {
  if (!faces) return undefined
  const style = drawnStyle(roof)
  if (style === 'flat') return undefined
  // A cone moves no outline: its one support only widens its circle (P6).
  if (style === 'cone') return faces
  const outline = faceOutline(roof.nodes, faces)
  if (outline === roof.nodes) return faces
  const sameWay = Math.sign(twiceArea(outline)) === Math.sign(twiceArea(roof.nodes))
  const carries = sameWay && isSimplePolygon(outline) && (style === 'hip' || style === 'mansard' ? hipFits(outline, roof.bulges) : true)
  if (carries) return faces
  warnOnce('A pitched roof could not be built on its walls\' faces; it is drawn on its drawn outline')
  return undefined
}

/**
 * v49 (round 2 Q5): a gable as built: an edge along a taller wall reaches to that wall's face and no further, whatever
 * its overhang (v51: from the face its edge is built on). Only where the roof ends moves; its slopes stay on the planes
 * they rise on. A gable's slopes are worked out on its frame, not as faces, so this is how it stops; every other style
 * keeps its eaves and is cut back to the face (stopBands). Exact on a gable's rectangle; off it (a point dragged) the
 * frame's ends are not on the drawn edges and the stop is that far out. A cone has no straight edge to stop.
 */
export function asBuilt<T extends Pick<RoofShape, 'overhangs' | 'style' | 'nodes' | 'bulges'>>(roof: T, faces?: readonly EdgeFace[]): T {
  if (roof.style !== 'gable' || !faces?.some((face) => face.stop !== undefined)) return roof
  const outers = effectiveOuters(roof.nodes, builtFaces(roof, faces))
  return { ...roof, overhangs: roof.overhangs.map((overhang, i) => (faces[i]?.stop === undefined ? overhang : faces[i].stop! - (outers?.[i] ?? HALF_WALL))) }
}

/**
 * What a pitched roof is built on (SPEC R2 rules P1, P5): its face outline, and per edge of it how far in from its
 * line the wall's inner face lies (`inner + move`), plus the way back from an edge of the face outline to the drawn
 * edge with the same index. With no faces, or none that move, the outline is the drawn nodes themselves.
 */
export function faceBuild(nodes: readonly Vec2[], faces?: readonly EdgeFace[]) {
  const outline = faceOutline(nodes, faces)
  const moves = faceMoves(nodes, faces) ?? nodes.map(() => 0)
  const count = nodes.length
  const inners = nodes.map((_, i) => {
    const inner = faces?.[i]?.inner
    if (inner === undefined) return HALF_WALL
    const back = inner + moves[i]
    return Math.abs(back - HALF_WALL) < 1e-9 ? HALF_WALL : back
  })
  /** The index of an edge of the face outline, by its two corners (the very points), or -1. */
  const indexOf = ([a, b]: readonly [Vec2, Vec2]) => outline.findIndex((p, i) => p === a && outline[(i + 1) % count] === b)
  return {
    outline,
    inner: (edge: [Vec2, Vec2]) => inners[indexOf(edge)] ?? HALF_WALL,
    /** the drawn edge an end piece's edge of the face outline stands for, so "up to roof" walls match their drawn line */
    drawn: (edge: [Vec2, Vec2]): [Vec2, Vec2] => {
      const i = indexOf(edge)
      return outline === nodes || i < 0 ? edge : [nodes[i], nodes[(i + 1) % count]]
    },
  }
}

/**
 * How far the roof's edge sits from its outline. The overhang is measured from the outer face of
 * what holds the edge up, `support` out from the outline: by default a wall, so 0 is flush with its
 * outer face, half a wall thickness out.
 */
export const reachFromOutline = (overhang: number, support = WALL_THICKNESS / 2): number => overhang + support

/**
 * A flat slab: the outline with each edge pushed out by its own overhang, extruded upward from the
 * roof's base. Its trim (the sides) is group 1, its top and bottom group 0.
 */
export function flatRoofGeometry(nodes: readonly Vec2[], build: RoofBuild = {}): BufferGeometry {
  const {
    bulges = nodes.map(() => 0),
    overhangs = nodes.map(() => ROOF_OVERHANG),
    baseOffset = 0,
    slabThickness = FLAT_THICKNESS,
    top = WALL_HEIGHT,
    proud = 0,
    supports,
    corners,
    cuts = [],
    cover = [],
  } = build
  // A shape point (x, y) becomes world (x, 0, -y) once the extrusion is turned
  // flat below, so the outline is passed in as (x, -z). The one flat outline every reader shares (flatOutline).
  // v46 (SPEC v46 rules 18-20): with Smooth blend on, its corners rounded (flatRoofOutline reads it alike).
  const flat = roundSlab(build, flatOutline(nodes, bulges, overhangs, { supports, proud, corners }), cover)
  const outline = flat.map((p) => new Vector2(p.x, -p.z))
  const empty = () => new BufferGeometry().setAttribute('position', new Float32BufferAttribute([], 3))
  // A drag can fold the whole outline onto one point; there is then nothing to draw.
  // It still has a position attribute: the selection outline and raycasting read it.
  if (outline.length < 3) return empty()
  // v42 (F5): the slab less what is drawn instead, as however many pieces are left (each with its holes).
  const shapes = cuts.length ? cutShapes(flat, cuts) : [new Shape(outline)]
  if (!shapes.length) return empty()
  // v19: the edge's pattern runs along each edge in metres, a slanting one as much as one along an axis (outlineRunUVs).
  const geometry = new ExtrudeGeometry(shapes, { depth: slabThickness, bevelEnabled: false, UVGenerator: outlineRunUVs(outline) })
  // Rotating by -90° about x maps the extrusion's depth onto world height.
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, top + baseOffset, 0)
  // v43 (SPEC v43 J2): the edge's v up from the house's ground, as every upright face's.
  const [position, uv] = [geometry.getAttribute('position'), geometry.getAttribute('uv')]
  for (const { start, count, materialIndex } of geometry.groups)
    if (materialIndex === SLAB_TRIM) for (let i = start; i < start + count; i++) uv.setY(i, position.getY(i))
  uv.needsUpdate = true
  return geometry
}

/** 0.1 mm steps: whole numbers keep the clipper from giving up on edges that run through each other's corners. */
const CUT_GRID = 10000

/**
 * v42 (F5): the flat outline less the union of the cuts, as extrusion shapes (a shape point is (x, -z), as above), each
 * with its holes. The whole outline when the clipper gives up, with a warning: a roof never vanishes for a bad cut.
 */
function cutShapes(flat: readonly Vec2[], cuts: readonly (readonly Vec2[])[]): Shape[] {
  const grid = (ring: readonly Vec2[]): Pair[] => ring.map((p) => [Math.round(p.x * CUT_GRID), Math.round(p.z * CUT_GRID)])
  let pieces: Polygon[]
  try {
    pieces = polygonClipping.difference([grid(flat)], ...cuts.filter((c) => c.length >= 3).map((c): Polygon => [grid(c)]))
  } catch (error) {
    warnOnce('A flat roof could not be cut where the level above stands on it; it is drawn whole', error)
    return [new Shape(flat.map((p) => new Vector2(p.x, -p.z)))]
  }
  const toShape = (ring: Pair[]) => ring.slice(1).map(([x, z]) => new Vector2(x / CUT_GRID, -z / CUT_GRID))
  return pieces.map(([outer, ...inner]) => {
    const shape = new Shape(toShape(outer))
    shape.holes = inner.map((ring) => new Path(toShape(ring)))
    return shape
  })
}

/** A flat, translucent fill of an outline, lifted just above the roof's base. */
export function outlineFillGeometry(
  nodes: readonly Vec2[],
  bulges: readonly number[] = nodes.map(() => 0),
  baseOffset = 0,
  top = WALL_HEIGHT,
): BufferGeometry {
  // Same shape-to-world mapping as the slab, so the fill matches the roof's footprint.
  const geometry = new ShapeGeometry(new Shape(sampleOutline(nodes, bulges).map((p) => new Vector2(p.x, -p.z))))
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, top + baseOffset + FILL_LIFT, 0)
  return geometry
}

interface Triangle {
  corners: [Vector3, Vector3, Vector3]
  /** the direction this face must point; its winding is fixed to match. v51: none where the corners are in order already, which a sliver's own normal cannot tell */
  outward?: Vector3
  group: number
  /** texture coordinates for a corner, given its position */
  uv: (p: Vector3) => [number, number]
}

/**
 * How far the gable is raised above the frame's ridge. The walls are centred on
 * the node line, so their outer top edge sits WALL_THICKNESS/2 further out, where
 * a slope would be lower; the slope's underside (SLOPE_THICKNESS below its top,
 * measured across the slope) must clear that edge at WALL_HEIGHT.
 */
export function gableLift(pitchDeg: number): number {
  const pitch = (pitchDeg * Math.PI) / 180
  return (WALL_THICKNESS / 2) * Math.tan(pitch) + SLOPE_THICKNESS / Math.cos(pitch)
}

/**
 * Where the two slopes of a gable meet. `halfAcross` is each slope's horizontal run from the
 * walls' centre line to the ridge when the pitches are equal; slope A (pitch a) rises from the
 * `-across` eave, slope B (pitch b) from the `+across` one, each lifted by its own gableLift.
 * `ridgeAcross` is the ridge's place across the roof (0 in the middle, negative toward A) and
 * `ridgeHeight` its height above the roof's base. The ridge is clamped just inside the walls, so a
 * very uneven pair on a narrow roof still leaves both slopes a run.
 */
export function gableProfile(halfAcross: number, pitchA: number, pitchB: number): { ridgeAcross: number; ridgeHeight: number } {
  const tanA = Math.tan((pitchA * Math.PI) / 180)
  const tanB = Math.tan((pitchB * Math.PI) / 180)
  const liftA = gableLift(pitchA)
  const meeting = (liftB: number) => (liftB - liftA + halfAcross * (tanB - tanA)) / (tanA + tanB)
  const liftB = gableLift(pitchB)
  const limit = Math.max(halfAcross - RIDGE_MARGIN, 0)
  const ridgeAcross = Math.max(-limit, Math.min(limit, meeting(liftB)))
  // Where the ridge is held back from the meeting point, the slopes no longer reach the same height
  // there; the higher one rules, so neither slope's underside drops below the walls it clears.
  const heightA = liftA + (ridgeAcross + halfAcross) * tanA
  const heightB = liftB + (halfAcross - ridgeAcross) * tanB
  return { ridgeAcross, ridgeHeight: Math.max(heightA, heightB) }
}

/** the ridge stays this far (m) inside the walls' centre lines */
const RIDGE_MARGIN = 0.02

/**
 * Two thin slopes meeting at the ridge, each overhanging the walls by its own side's overhang and
 * rising at its own pitch (A on the `-across` side, B on `+across`), and the two chalk gable
 * ends that fill the space under the slope tops over the wall rectangle.
 */
export function gableRoofGeometry(
  nodes: readonly Vec2[],
  pitchDeg: number,
  ridgeAlongFirstEdge: boolean,
  build: RoofBuild = {},
): BufferGeometry {
  const { slopes, ends } = gablePieces(nodes, pitchDeg, ridgeAlongFirstEdge, build)
  return buildGeometry([...slopes.flat(), ...ends.flatMap((end) => end.faces)])
}

/**
 * v51 (SPEC v51 rule 17): per side of a gable (the -across one first), whether its eave is stopped at a taller wall along
 * the whole of it (EdgeFace.stop): cut plumb at the wall's face, not square to its slope, so no wedge is left under it.
 */
export function plumbEaves(nodes: readonly Vec2[], frame: Pick<GableFrame, 'centre' | 'axis' | 'across'>, faces?: readonly EdgeFace[]): [boolean, boolean] {
  const plumb: [boolean, boolean] = [false, false]
  nodes.forEach((node, i) => {
    if (faces?.[i]?.stop === undefined) return
    const slot = gableEdgeSlot(frame, node, nodes[(i + 1) % nodes.length])
    if (slot.kind === 'eave') plumb[slot.side] = true
  })
  return plumb
}

/** One gable end: its two faces (outside, then inside), and its outline on each, in order round it. */
interface GableEnd {
  faces: Triangle[]
  outer: Vector3[]
  inner: Vector3[]
}

/** A gable's triangles as the closed solids they make: each slope a thin box, each end the faces of a wall's end. */
function gablePieces(
  drawnNodes: readonly Vec2[],
  pitchDeg: number,
  ridgeAlongFirstEdge: boolean,
  { overhangs = drawnNodes.map(() => ROOF_OVERHANG), pitchDegB = pitchDeg, baseOffset = 0, top = WALL_HEIGHT, raised = [], faces }: RoofBuild = {},
): { slopes: [Triangle[], Triangle[]]; ends: GableEnd[] } {
  // R2: built on the face outline (the drawn nodes themselves on plain walls), each end as thick as its wall.
  const built = faceBuild(drawnNodes, faces)
  const nodes = built.outline
  const base = top + baseOffset
  const frame = gableFrame(nodes, pitchDeg, ridgeAlongFirstEdge, base)
  const { centre, axis, across, halfAlong, halfAcross } = frame
  const up = new Vector3(0, 1, 0)
  const sides = gableOverhangs(nodes, frame, overhangs)
  // The ridge as built: where the slopes meet, raised so each clears the walls.
  const { ridgeAcross, ridgeHeight: ridgeAbove } = gableProfile(halfAcross, pitchDeg, pitchDegB)
  const ridgeHeight = base + ridgeAbove

  // The overhangs run past the walls along the ridge (per end) and across the eaves (per side).
  const reachAlong = sides.ends.map((overhang) => halfAlong + reachFromOutline(overhang))
  const point = (across_: number, along: number, height: number) =>
    new Vector3(
      centre.x + across.x * across_ + axis.x * along,
      height,
      centre.z + across.z * across_ + axis.z * along,
    )
  const axisV = new Vector3(axis.x, 0, axis.z)
  const acrossV = new Vector3(across.x, 0, across.z)
  const centreV = new Vector3(centre.x, 0, centre.z)

  const slopes: [Triangle[], Triangle[]] = [[], []]
  let triangles: Triangle[] = slopes[0]
  const quad = (a: Vector3, b: Vector3, c: Vector3, d: Vector3, outward: Vector3, group: number, uv: Triangle['uv']) => {
    triangles.push({ corners: [a, b, c], outward, group, uv }, { corners: [a, c, d], outward, group, uv })
  }
  const pitches = [pitchDeg, pitchDegB].map((deg) => (deg * Math.PI) / 180)
  const plumb = plumbEaves(nodes, frame, faces)

  for (const s of [-1, 1]) {
    const side = s < 0 ? 0 : 1
    triangles = slopes[side]
    const sin = Math.sin(pitches[side])
    const cos = Math.cos(pitches[side])
    const tan = Math.tan(pitches[side])
    const reachAcross = halfAcross + reachFromOutline(sides.eaves[side])
    const ridgeEnd = (along: number) => point(ridgeAcross, along, ridgeHeight)
    // The eave dips below the ridge by this slope's run, from the ridge out to the eave.
    const eaveEnd = (along: number) => point(s * reachAcross, along, ridgeHeight - (reachAcross - s * ridgeAcross) * tan)
    // Each slope's surface normal, and the direction straight down its face.
    const normal = acrossV.clone().multiplyScalar(s * sin).add(up.clone().multiplyScalar(cos))
    const downSlope = acrossV.clone().multiplyScalar(s * cos).add(up.clone().multiplyScalar(-sin))
    const uv = (p: Vector3) => {
      const rel = p.clone().sub(centreV)
      return [rel.dot(axisV) / SHINGLE_TILE, rel.dot(downSlope) / SHINGLE_TILE] as [number, number]
    }
    const thick = normal.clone().multiplyScalar(-SLOPE_THICKNESS)
    const thickAtEave = plumb[side] ? new Vector3(0, -SLOPE_THICKNESS / cos, 0) : thick

    const r0 = ridgeEnd(-reachAlong[0])
    const r1 = ridgeEnd(reachAlong[1])
    const e0 = eaveEnd(-reachAlong[0])
    const e1 = eaveEnd(reachAlong[1])
    // Top and bottom faces, then the four edges: ridge, eave and both ends.
    quad(r0, r1, e1, e0, normal, GABLE_SLOPES, uv)
    quad(r0.clone().add(thick), e0.clone().add(thickAtEave), e1.clone().add(thickAtEave), r1.clone().add(thick), normal.clone().negate(), GABLE_SLOPES, uv)
    quad(r0, r1, r1.clone().add(thick), r0.clone().add(thick), acrossV.clone().multiplyScalar(-s), GABLE_SLOPES, uv)
    quad(e0, e1, e1.clone().add(thickAtEave), e0.clone().add(thickAtEave), acrossV.clone().multiplyScalar(s), GABLE_SLOPES, uv)
    quad(r0, e0, e0.clone().add(thickAtEave), r0.clone().add(thick), axisV.clone().negate(), GABLE_SLOPES, uv)
    quad(r1, e1, e1.clone().add(thickAtEave), r1.clone().add(thick), axisV.clone(), GABLE_SLOPES, uv)
  }

  // The gable ends continue the end walls: as thick as a wall and flush with both its
  // faces, from the roof's base up to the slopes' underside. The lift puts that underside
  // exactly at the base over the walls' outer corners, so each end is a triangle, or when the
  // pitches differ a triangle with a sliver beside the apex, where the two undersides meet the ridge
  // at different heights.
  const halfWall = WALL_THICKNESS / 2
  const wide = halfAcross + halfWall
  const [apexA, apexB] = pitches.map((pitch) => ridgeHeight - SLOPE_THICKNESS / Math.cos(pitch))
  const endEdges = edgesBySlot(nodes, frame).ends
  const endInner = endEdges.map(built.inner)
  const ends: GableEnd[] = []
  for (const s of [-1, 1]) {
    const outward = axisV.clone().multiplyScalar(s)
    const end: GableEnd = { faces: [], outer: [], inner: [] }
    ends.push(end)
    triangles = end.faces
    for (const [along, facing] of [
      [s * (halfAlong + halfWall), outward],
      [s * (halfAlong - endInner[s < 0 ? 0 : 1]), outward.clone().negate()],
    ] as const) {
      const left = point(-wide, along, base)
      const right = point(wide, along, base)
      const uv = () => [0, 0] as [number, number]
      // Round the end: along the base, up slope B's underside to the ridge, and down slope A's.
      const ring = Math.abs(apexA - apexB) < 1e-9 ? [left, right, point(ridgeAcross, along, apexA)] : [left, right, point(ridgeAcross, along, apexB), point(ridgeAcross, along, apexA)]
      if (facing === outward) end.outer = ring
      else end.inner = ring
      if (Math.abs(apexA - apexB) < 1e-9) {
        triangles.push({ corners: [left, right, point(ridgeAcross, along, apexA)], outward: facing, group: GABLE_ENDS, uv })
        continue
      }
      const onA = point(ridgeAcross, along, apexA)
      const onB = point(ridgeAcross, along, apexB)
      // Split from the lower apex, so both triangles stay inside the end's outline.
      const pair: [Vector3, Vector3, Vector3][] =
        apexA < apexB
          ? [[onA, left, right], [onA, right, onB]]
          : [[left, right, onB], [left, onB, onA]]
      for (const corners of pair) triangles.push({ corners, outward: facing, group: GABLE_ENDS, uv })
    }
  }

  // v49: an end is cut back to the face of a taller wall along an edge too (stopBands).
  const bands = stopBands(drawnNodes, overhangs, faces)
  if (raised.length === 0 && bands.length === 0) return { slopes, ends }
  // v15: an end with an "up to roof" wall along it is drawn only where that wall is not (SPEC v15 rule 19).
  const kept = ends.flatMap((end, i) => {
    const s = i === 0 ? -1 : 1
    const whole: EndPiece = {
      // The drawn edge: coverOf matches the raised walls by their drawn line, which a moved line can miss.
      edge: built.drawn(endEdges[i]),
      origin: { x: centre.x + axis.x * s * halfAlong, z: centre.z + axis.z * s * halfAlong },
      along: across,
      out: { x: axis.x * s, z: axis.z * s },
      half: halfWall,
      inner: endInner[i],
      base,
      strips: [
        { from: -wide, to: ridgeAcross, outer: [base, apexA], inner: [base, apexA] },
        { from: ridgeAcross, to: wide, outer: [apexB, base], inner: [apexB, base] },
      ],
    }
    const piece = trimEnd(whole, bands)
    return piece !== whole || coverOf(piece, raised).length ? stripEnds(piece, raised) : [end]
  })
  return { slopes, ends: kept }
}

/** A plan line an "up to roof" wall stands on: its two ends, and how far its body reaches off the line (none if left out). */
export type RaisedRun = readonly [Vec2, Vec2, number?]

/** how far (m) off an end's line an "up to roof" wall may stand and still take its place (SPEC v15 rule 19) */
export const RAISED_REACH = 0.02

/**
 * The stretches along an end piece (in its own `s`) that "up to roof" walls on its edge's line take. A wall that
 * reaches the edge's end takes the piece's end too, where it overlaps the next wall's corner.
 */
export function coverOf(piece: EndPiece, raised: readonly RaisedRun[]): [number, number][] {
  const [a, b] = piece.edge
  const span = Math.hypot(b.x - a.x, b.z - a.z)
  if (span === 0) return []
  const dir = { x: (b.x - a.x) / span, z: (b.z - a.z) / span }
  const off = (p: Vec2) => Math.abs(dir.x * (p.z - a.z) - dir.z * (p.x - a.x))
  const at = (p: Vec2) => (p.x - piece.origin.x) * piece.along.x + (p.z - piece.origin.z) * piece.along.z
  const low = Math.min(...piece.strips.map((strip) => strip.from))
  const high = Math.max(...piece.strips.map((strip) => strip.to))
  const [first, last] = [at(a), at(b)].sort((p, q) => p - q)
  const cover: [number, number][] = []
  for (const [p, q, body = 0] of raised) {
    // The wall takes the end where its body stands on the edge's line: centred on it, or flush with a face.
    const reach = RAISED_REACH + body
    if (off(p) > reach || off(q) > reach) continue
    let [from, to] = [at(p), at(q)].sort((m, n) => m - n)
    if (from <= first + reach) from = low
    if (to >= last - reach) to = high
    from = Math.max(from, low)
    to = Math.min(to, high)
    if (to > from) cover.push([from, to])
  }
  return cover
}

/** The strips with the stretches `cover` takes cut out; each top stays on its straight line. */
function uncovered(strips: readonly EndStrip[], cover: readonly [number, number][]): EndStrip[] {
  const piece = (strip: EndStrip, from: number, to: number): EndStrip => {
    const at = (heights: [number, number], s: number) => heights[0] + ((heights[1] - heights[0]) * (s - strip.from)) / (strip.to - strip.from)
    return { from, to, outer: [at(strip.outer, from), at(strip.outer, to)], inner: [at(strip.inner, from), at(strip.inner, to)] }
  }
  let parts = [...strips]
  for (const [c0, c1] of cover) {
    parts = parts.flatMap((strip) => {
      if (c1 <= strip.from || c0 >= strip.to) return [strip]
      const kept: EndStrip[] = []
      if (strip.from < c0 - SAME_SPOT) kept.push(piece(strip, strip.from, c0))
      if (strip.to > c1 + SAME_SPOT) kept.push(piece(strip, c1, strip.to))
      return kept
    })
  }
  return parts
}

/** closer than this (m), two corners of an end are one */
const SAME_SPOT = 1e-7

/**
 * An end piece's faces, strip by strip, each as a gable end is: an outer and an inner face, and their outlines in the
 * same order round, for a cut to close. Stretches "up to roof" walls take are left out.
 */
function stripEnds(piece: EndPiece, raised: readonly RaisedRun[] = []): GableEnd[] {
  const { origin, along, out, half, base } = piece
  const point = (s: number, o: number, h: number) => new Vector3(origin.x + along.x * s + out.x * o, h, origin.z + along.z * s + out.z * o)
  const outward = new Vector3(out.x, 0, out.z)
  const uv = () => [0, 0] as [number, number]
  return uncovered(piece.strips, coverOf(piece, raised)).flatMap((strip) => {
    const ringAt = (o: number, [h0, h1]: [number, number]) => [point(strip.from, o, base), point(strip.to, o, base), point(strip.to, o, h1), point(strip.from, o, h0)]
    let outer = ringAt(half, strip.outer)
    let inner = ringAt(-piece.inner, strip.inner)
    // A corner on the one before it on both faces (a triangle's foot on the base) is the same corner.
    const keep = outer.map((p, k) => k === 0 || p.distanceTo(outer[k - 1]) > SAME_SPOT || inner[k].distanceTo(inner[k - 1]) > SAME_SPOT)
    if (outer[0].distanceTo(outer[3]) <= SAME_SPOT && inner[0].distanceTo(inner[3]) <= SAME_SPOT) keep[3] = false
    outer = outer.filter((_, k) => keep[k])
    inner = inner.filter((_, k) => keep[k])
    if (outer.length < 3) return []
    const faces: Triangle[] = []
    for (const [ring, facing] of [
      [outer, outward],
      [inner, outward.clone().negate()],
    ] as const) {
      for (let k = 1; k + 1 < ring.length; k++) {
        const corners: Triangle['corners'] = [ring[0], ring[k], ring[k + 1]]
        if (corners[1].clone().sub(corners[0]).cross(corners[2].clone().sub(corners[0])).length() > 1e-12) faces.push({ corners, outward: facing, group: GABLE_ENDS, uv })
      }
    }
    return faces.length ? [{ faces, outer, inner }] : []
  })
}

/** The corners of a ring, with any that sit on the one before dropped. */
function distinct(ring: readonly Vec2[]): Vec2[] {
  const kept = ring.filter((p, i) => Math.hypot(p.x - ring[(i + ring.length - 1) % ring.length].x, p.z - ring[(i + ring.length - 1) % ring.length].z) > SAME_SPOT)
  return kept
}

/** A slope face with an underside on a plane of its own (GableStrip), not `drop` under its top, and shingles laid from elsewhere. */
interface GableStrip extends SlopeFace {
  under?: Pick<SlopeFace, 'h' | 'g'>
  shingles: { from: Vector3; along: Vector3; down: Vector3 }
}

/** m: an upright side no higher than this is none: the cutter takes its top and its foot for one corner (WELD, core/csg.ts) */
const FLAT_SIDE = 2e-5

/**
 * One slope of a shed, butterfly or hip roof as a closed solid: its outline lifted to the slope's plane on top, the
 * same `drop` lower underneath, and upright sides round it. The shingle runs along the slope and down it, as a gable's.
 * v51: and a strip of a gable's slope (gableStrips), which may come down to nothing along a side.
 */
function slopeSolid(face: SlopeFace | GableStrip, holes: readonly Vec2[][] = []): Triangle[] {
  let ring = distinct(face.polygon)
  if (ring.length < 3) return []
  const twiceArea = (r: readonly Vec2[]) => {
    let twice = 0
    r.forEach((a, i) => (twice += a.x * r[(i + 1) % r.length].z - r[(i + 1) % r.length].x * a.z))
    return twice
  }
  // The shingles start at the outline's first corner; v51: at the uncut one's, so a wall beside it does not move them.
  const uncut = face.whole ? distinct(face.whole) : ring
  const first = twiceArea(uncut) < 0 ? uncut[uncut.length - 1] : uncut[0]
  if (twiceArea(ring) < 0) ring = [...ring].reverse()
  // v17: a hole (where a dormer stands) runs the other way round, so the outside of each of its edges is its right too.
  const inner = holes.map(distinct).filter((hole) => hole.length >= 3).map((hole) => (twiceArea(hole) > 0 ? [...hole].reverse() : hole))
  const corners = [...ring, ...inner.flat()]
  const { under, shingles } = 'shingles' in face ? face : {}
  const topOf = (p: Vec2) => new Vector3(p.x, faceTop(face, p), p.z)
  const bottomOf = (p: Vec2) => {
    if (!under) return new Vector3(p.x, faceTop(face, p) - face.drop, p.z)
    const [top, foot] = [faceTop(face, p), under.h + under.g.x * p.x + under.g.z * p.z]
    return new Vector3(p.x, top - foot <= FLAT_SIDE ? top : foot, p.z)
  }
  const tan = Math.hypot(face.g.x, face.g.z)
  const uphill = tan > 0 ? new Vector3(face.g.x / tan, 0, face.g.z / tan) : new Vector3(1, 0, 0)
  const cos = 1 / Math.sqrt(1 + tan * tan)
  const alongV = shingles?.along ?? new Vector3(-uphill.z, 0, uphill.x)
  const downSlope = shingles?.down ?? new Vector3(-uphill.x * cos, -tan * cos, -uphill.z * cos)
  const origin = shingles?.from ?? topOf(first)
  const uv = (p: Vector3) => {
    const rel = p.clone().sub(origin)
    return [rel.dot(alongV) / SHINGLE_TILE, rel.dot(downSlope) / SHINGLE_TILE] as [number, number]
  }
  // Every triangle in the outline's own order, so each side of one runs back along the one beside it.
  const triangles: Triangle[] = []
  for (const [a, b, c] of ShapeUtils.triangulateShape(
    ring.map((p) => new Vector2(p.x, p.z)),
    inner.map((hole) => hole.map((p) => new Vector2(p.x, p.z))),
  )) {
    triangles.push({ corners: [topOf(corners[a]), topOf(corners[c]), topOf(corners[b])], group: GABLE_SLOPES, uv })
    triangles.push({ corners: [bottomOf(corners[a]), bottomOf(corners[b]), bottomOf(corners[c])], group: GABLE_SLOPES, uv })
  }
  for (const loop of [ring, ...inner]) {
    loop.forEach((p, i) => {
      const q = loop[(i + 1) % loop.length]
      const [pt, qt, qb, pb] = [topOf(p), topOf(q), bottomOf(q), bottomOf(p)]
      if (qt.y !== qb.y) triangles.push({ corners: [pt, qt, qb], group: GABLE_SLOPES, uv })
      if (pt.y !== pb.y) triangles.push({ corners: [pt, qb, pb], group: GABLE_SLOPES, uv })
    })
  }
  return triangles
}

/**
 * A shed, butterfly or hip roof's pieces on a level whose top is `top` (SPEC v15 rules 13–15), as drawStyle draws
 * it; null for any other roof, or one whose outline cannot carry its style right now.
 */
export function pitchedPiecesOf(drawnRoof: RoofShape, top = WALL_HEIGHT, faces?: readonly EdgeFace[]): PitchedPieces | null {
  const roof = asBuilt(drawnRoof, faces)
  const style = drawnStyle(roof)
  const build: PitchedBuild = { base: top + roof.baseOffset, thickness: SLOPE_THICKNESS, reach: (overhang: number) => reachFromOutline(overhang) }
  const piecesOn = (shape: RoofShape, on: PitchedBuild): PitchedPieces | null => {
    if (style === 'shed') return shedPieces(shape, on)
    if (style === 'butterfly') return butterflyPieces(shape, on)
    if (style === 'hip') return hipPieces(shape, on)
    // v17: a mansard is a hip's faces broken at the break (SPEC v17 rule 11).
    if (style === 'mansard') return mansardPieces(shape, on)
    return null
  }
  // R2: on the face outline (SPEC R2 rule P1), unless it cannot carry the roof: then on the drawn nodes as it always
  // was (P8, builtFaces).
  const on = builtFaces(roof, faces)
  const built = faceBuild(roof.nodes, on)
  const made = (): PitchedPieces | null => {
    if (built.outline === roof.nodes) return piecesOn(roof, on ? { ...build, inner: built.inner } : build)
    // builtFaces has checked that the face outline carries this style, so the builder takes it.
    const pieces = piecesOn({ ...roof, nodes: built.outline }, { ...build, inner: built.inner })
    // P8's last resort: a builder that still refuses the face outline gets the drawn nodes, as before R2.
    if (!pieces) return piecesOn(roof, build)
    return { faces: pieces.faces, ends: pieces.ends.map((end) => ({ ...end, edge: built.drawn(end.edge) })) }
  }
  const pieces = made()
  // v49: cut back to the face of a taller wall along an edge, faces and end pieces. A mansard drawn as its hip keeps its
  // faces untagged (pitchHandles reads that); its own faces carry their planes already.
  const bands = stopBands(roof.nodes, roof.overhangs, faces)
  if (!pieces || bands.length === 0) return pieces
  const cut = clipFaces(pieces.faces, bands, style !== 'mansard')
  // A roof only ever stopped along whole edges keeps its shingles where v49 laid them, from the first corner of what is left.
  const left = faces?.some((face) => face.parts) ? cut : cut.map((face) => ({ ...face, whole: undefined }))
  return { faces: left, ends: pieces.ends.map((end) => trimEnd(end, bands)) }
}

/** v49: an end piece with what stands in the bands past a taller wall's face taken out (stopBands); else the very piece. */
function trimEnd(piece: EndPiece, bands: readonly StopBand[]): EndPiece {
  const low = Math.min(...piece.strips.map((strip) => strip.from))
  const high = Math.max(...piece.strips.map((strip) => strip.to))
  const cover = bandCover(piece, bands)
    .map(([from, to]): [number, number] => [Math.max(from, low), Math.min(to, high)])
    .filter(([from, to]) => to > from)
  return cover.length === 0 ? piece : { ...piece, strips: uncovered(piece.strips, cover) }
}

/** A shed, butterfly or hip roof's slopes and ends, each a closed solid, with the ends "up to roof" walls take left out. */
function pitchedSolids(pieces: PitchedPieces, raised: readonly RaisedRun[] = [], holes: readonly Vec2[][] = []): { slopes: Triangle[][]; ends: GableEnd[] } {
  return { slopes: pieces.faces.flatMap((face) => holedSolids(face, holes)), ends: pieces.ends.flatMap((piece) => stripEnds(piece, raised)) }
}

/**
 * v17: a slope with the footprints of the dormers standing on it taken out (SPEC v17 rule 12): each piece left a solid
 * of its own, with upright sides round the holes. A slope no footprint reaches is the very slope it always was.
 */
function holedSolids(face: SlopeFace, holes: readonly Vec2[][]): Triangle[][] {
  if (!holes.length) return [slopeSolid(face)]
  const { polygon, whole } = face
  try {
    return clipped(whole ? [polygon, whole] : [polygon], holes, ({ onGrid, back }) => {
      /** An outline less the holes that touch it; null when none does. */
      const less = (outline: readonly Vec2[]) => {
        const subject: Polygon = [onGrid(outline)]
        const touching = holes.filter((hole) => polygonClipping.intersection(subject, [onGrid(hole)]).length > 0)
        return touching.length ? polygonClipping.difference(subject, ...touching.map((hole): Polygon => [onGrid(hole)])) : null
      }
      // v51: with a taller wall beside it the shingles start where they would without the wall: on the piece the dormers
      // leave of the uncut outline that this one is part of.
      const uncut = whole && less(whole)
      const from = (outer: Polygon[number]): Pick<SlopeFace, 'whole'> => {
        if (!uncut) return { whole }
        const shared = uncut.map(([ring]) => ({ ring, area: polygonClipping.intersection([outer], [ring]).reduce((sum, [part]) => sum + Math.abs(signedArea(back(part))), 0) }))
        return { whole: cleaned(back(shared.sort((a, b) => b.area - a.area)[0].ring)) }
      }
      const pieces = less(polygon)
      if (!pieces) return [slopeSolid({ ...face, ...from(onGrid(polygon)) })]
      return pieces.map(([outer, ...inner]) => slopeSolid({ ...face, ...from(outer), polygon: cleaned(back(outer)) }, inner.map((hole) => cleaned(back(hole)))))
    })
  } catch (error) {
    // The clipper gave up on this slope: it is drawn whole, without the dormers' cut, rather than not at all.
    warnOnce('A roof slope could not be cut where its dormers stand; it is drawn whole', error)
    return [slopeSolid(face)]
  }
}

/**
 * v17: a gable's two slopes as plane faces (slope A on the -across side, then B), each its slab's top over the plan from
 * its eave to the ridge, `drop` above its underside straight down: what a dormer stands on (SPEC v17 rule 12).
 */
export function gableSlopeFaces(drawnRoof: RoofShape, top = WALL_HEIGHT, faces?: readonly EdgeFace[]): SlopeFace[] {
  const roof = asBuilt(drawnRoof, faces)
  const base = top + roof.baseOffset
  // R2: on the face outline, as gablePieces builds it (SPEC R2 rules P1, P8).
  const nodes = faceOutline(roof.nodes, builtFaces(roof, faces))
  const frame = gableFrame(nodes, roof.pitchDeg, roof.ridgeAlongFirstEdge, base)
  const { centre, axis, across, halfAlong, halfAcross } = frame
  const sides = gableOverhangs(nodes, frame, roof.overhangs)
  const { ridgeAcross, ridgeHeight: ridgeAbove } = gableProfile(halfAcross, roof.pitchDeg, roof.pitchDegB)
  const ridgeHeight = base + ridgeAbove
  const [v0, v1] = sides.ends.map((overhang) => halfAlong + reachFromOutline(overhang))
  const at = (u: number, v: number): Vec2 => ({ x: centre.x + across.x * u + axis.x * v, z: centre.z + across.z * u + axis.z * v })
  const offset = centre.x * across.x + centre.z * across.z
  const slopes = ([-1, 1] as const).map((s, i): SlopeFace => {
    const pitch = ((i === 0 ? roof.pitchDeg : roof.pitchDegB) * Math.PI) / 180
    const tan = Math.tan(pitch)
    const reach = halfAcross + reachFromOutline(sides.eaves[i])
    // Its top is ridgeHeight at the ridge, falling `tan` per metre across, away from it.
    const g = { x: -s * across.x * tan, z: -s * across.z * tan }
    const h = ridgeHeight + s * (ridgeAcross + offset) * tan
    const polygon = s < 0 ? [at(-reach, -v0), at(ridgeAcross, -v0), at(ridgeAcross, v1), at(-reach, v1)] : [at(ridgeAcross, -v0), at(reach, -v0), at(reach, v1), at(ridgeAcross, v1)]
    return { polygon, h, g, drop: SLOPE_THICKNESS / Math.cos(pitch) }
  })
  // v51 (SPEC v51 rule 14): less what taller walls along part of an edge take of them.
  const bands = stopBands(roof.nodes, roof.overhangs, partsOnly(faces))
  return bands.length ? clipFaces(slopes, bands) : slopes
}

/** v17: the plane faces a dormer can stand on: a gable's two slopes, a shed's, butterfly's, hip's or mansard's faces; null for a flat roof or a cone. */
export function roofPlaneFaces(roof: RoofShape, top = WALL_HEIGHT, faces?: readonly EdgeFace[]): SlopeFace[] | null {
  if (drawnStyle(roof) === 'gable') return gableSlopeFaces(roof, top, faces)
  return pitchedPiecesOf(roof, top, faces)?.faces ?? null
}

/**
 * A gable's slopes and ends as closed solids: as it always was, unless something is cut out of its slopes. v17: with
 * dormers' footprints taken out, its slopes are plane slabs with holes. v51 (SPEC v51 rule 14): where a taller wall
 * takes part of an edge its slopes are cut in strips (gableStrips), the rest of them as they ever were.
 */
function gableSolids(roof: RoofShape, build: RoofBuild & { top: number }, holes: readonly Vec2[][], faces?: readonly EdgeFace[]): { slopes: Triangle[][]; ends: GableEnd[] } {
  const whole = gablePieces(roof.nodes, roof.pitchDeg, roof.ridgeAlongFirstEdge, build)
  if (holes.length) return { slopes: gableSlopeFaces(roof, build.top, faces).flatMap((face) => holedSolids(face, holes)), ends: whole.ends }
  if (!faces?.some((face) => face.parts)) return whole
  const bands = stopBands(roof.nodes, roof.overhangs, partsOnly(faces))
  return { slopes: clipFaces(gableStrips(roof, build.top, faces), bands).map((strip) => slopeSolid(strip)), ends: whole.ends }
}

/**
 * v51: a gable's two slopes, uncut, as gablePieces builds them, in strips along the ridge whose tops and undersides are
 * planes, to be cut straight down: a slab square to its slope has a wedge past the ridge, under the square end of it, and
 * another out to the eave, over that end; none where the eave is cut plumb (plumbEaves).
 */
function gableStrips(roof: RoofShape, top: number, faces?: readonly EdgeFace[]): GableStrip[] {
  const on = builtFaces(roof, faces)
  const nodes = faceOutline(roof.nodes, on)
  const frame = gableFrame(nodes, roof.pitchDeg, roof.ridgeAlongFirstEdge, 0)
  const { centre, axis, across } = frame
  const plumb = plumbEaves(nodes, frame, on)
  const whole = gableSlopeFaces(roof, top, faces?.map(({ outer, inner, stop }) => ({ outer, inner, ...(stop === undefined ? {} : { stop }) })))
  return whole.flatMap((slope, side): GableStrip[] => {
    // Its corners: the two ends of its eave and of its ridge (gableSlopeFaces), and which way is down it on the plan.
    const [eave, ridge] = side === 0 ? [[0, 3], [1, 2]] : [[1, 2], [0, 3]]
    const [e0, e1, r0, r1] = [...eave, ...ridge].map((k) => slope.polygon[k])
    const s = side === 0 ? -1 : 1
    const out = { x: s * across.x, z: s * across.z }
    const pitch = Math.atan(Math.hypot(slope.g.x, slope.g.z))
    const back = SLOPE_THICKNESS * Math.sin(pitch)
    const shingles = { from: new Vector3(centre.x, 0, centre.z), along: new Vector3(axis.x, 0, axis.z), down: new Vector3(out.x * Math.cos(pitch), -Math.sin(pitch), out.z * Math.cos(pitch)) }
    const inward = (p: Vec2): Vec2 => ({ x: p.x - out.x * back, z: p.z - out.z * back })
    /** The plane of an end square to the slope, through the line of its top corners. */
    const square = (p: Vec2) => {
      const g = { x: out.x / Math.tan(pitch), z: out.z / Math.tan(pitch) }
      return { g, h: faceTop(slope, p) - g.x * p.x - g.z * p.z }
    }
    const strip = (polygon: Vec2[], more: Partial<GableStrip> = {}): GableStrip => ({ ...slope, polygon, shingles, ...more })
    const foot = { g: slope.g, h: slope.h - slope.drop }
    const [i0, i1] = plumb[side] ? [e0, e1] : [inward(e0), inward(e1)]
    return [
      strip([r0, i0, i1, r1]),
      strip([inward(r0), r0, r1, inward(r1)], { ...square(r0), under: foot }),
      ...(plumb[side] ? [] : [strip([i0, e0, e1, i1], { under: square(e0) })]),
    ]
  })
}

/** A cone as it is drawn: its eave's circle and the points it is drawn through, its underside's height and its own. */
export interface ConeForm {
  center: Vec2
  radius: number
  base: number
  height: number
  ring: Vec2[]
  /** v51 (SPEC v51 rule 15): what taller walls take out of it, rings on the plan (EdgeFace.cuts) */
  cuts: readonly (readonly Vec2[])[]
}

function coneForm(circle: { center: Vec2; radius: number }, pitchDeg: number, { overhangs = [ROOF_OVERHANG], baseOffset = 0, top = WALL_HEIGHT, faces }: RoofBuild): ConeForm {
  const { center } = circle
  // A cone has one overhang: every edge alike, and the widest if they ever differ. R2: one support too, the
  // furthest outer face of its arcs' walls (SPEC R2 rule P6).
  const radius = circle.radius + reachFromOutline(Math.max(...overhangs), coneSupport(faces))
  const base = top + baseOffset
  const height = radius * Math.tan((pitchDeg * Math.PI) / 180)
  // Two half circles, sampled as a wall of that size would be.
  const ring = sampleOutline(
    [
      { x: center.x - radius, z: center.z },
      { x: center.x + radius, z: center.z },
    ],
    [radius, radius],
  )
  return { center, radius, base, height, ring, cuts: faces?.[0]?.cuts ?? [] }
}

/** v50: the cone a roof is drawn as (SPEC v50 rule 17); null for any other. `faces` are the walls' under it (pitchedEdgeFaces). */
export function drawnCone(roof: RoofShape, top: number, faces?: readonly EdgeFace[]): ConeForm | null {
  return drawnStyle(roof) === 'cone' ? coneForm(circleOf(roof.nodes, roof.bulges)!, roof.pitchDeg, { ...roof, top, faces }) : null
}

/**
 * A cone from the outline's circle, pushed out by the overhang, up to an apex over
 * its centre, closed underneath by a flat disc at the roof's base.
 */
export function coneRoofGeometry(circle: { center: Vec2; radius: number }, pitchDeg: number, build: RoofBuild = {}): BufferGeometry {
  const form = coneForm(circle, pitchDeg, build)
  const { center, radius, base, height, ring } = form
  if (form.cuts.length) return buildGeometry(cutCone(form))
  const apex = new Vector3(center.x, base + height, center.z)
  const middle = new Vector3(center.x, base, center.z)
  // A whole number of tiles around, so the texture meets itself without a seam.
  const around = Math.max(1, Math.round((2 * Math.PI * radius) / SHINGLE_TILE))
  const down = Math.hypot(radius, height) / SHINGLE_TILE

  const triangles: Triangle[] = []
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]
    const a = new Vector3(p.x, base, p.z)
    const b = new Vector3(q.x, base, q.z)
    const u = (step: number) => (step / ring.length) * around
    const uv = (corner: Vector3): [number, number] =>
      corner === a ? [u(i), down] : corner === b ? [u(i + 1), down] : [u(i + 0.5), 0]
    // The surface is nowhere vertical, so its outside is the side that faces up.
    triangles.push({ corners: [a, b, apex], outward: new Vector3(0, 1, 0), group: GABLE_SLOPES, uv })
  })
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]
    const q = ring[(i + 1) % ring.length]
    const corners: Triangle['corners'] = [new Vector3(p.x, base, p.z), new Vector3(q.x, base, q.z), middle]
    triangles.push({ corners, outward: new Vector3(0, -1, 0), group: GABLE_SLOPES, uv: () => [0, 0] })
  }
  return buildGeometry(triangles)
}

/**
 * v51 (SPEC v51 rule 15): a cone with what taller walls take out of it gone, as one closed solid: what is left of it on
 * the plan (coneCells) raised to its slope, its underside the same tiles level at the base, and an upright side where it is cut.
 */
function cutCone({ center, radius, base, height, ring, cuts }: ConeForm): Triangle[] {
  const around = Math.max(1, Math.round((2 * Math.PI * radius) / SHINGLE_TILE))
  const down = Math.hypot(radius, height) / SHINGLE_TILE
  const { points, tiles, edges } = coneCells(center, ring, coneLeft(ring, cuts))
  /** How far a plan point lies over one of the cone's flat sides from the eave to the tip (0 to 1), and along the eave. */
  const onSide = (side: number) => {
    const [p, q] = [ring[side], ring[(side + 1) % ring.length]]
    const twice = (q.x - p.x) * (center.z - p.z) - (q.z - p.z) * (center.x - p.x)
    return (one: { x: number; z: number }) => {
      const up = ((q.x - p.x) * (one.z - p.z) - (q.z - p.z) * (one.x - p.x)) / twice
      return { up, along: ((one.x - p.x) * (center.z - p.z) - (one.z - p.z) * (center.x - p.x)) / twice + up / 2 }
    }
  }
  const sides = ring.map((_, side) => onSide(side))
  // One height for a corner the tiles share, to the last bit. One the cutter takes for the base's is the base's.
  const tops = new Map<number, number>([[0, base + height]])
  for (const { corners, side } of tiles)
    for (const name of corners) {
      if (tops.has(name)) continue
      const top = base + height * sides[side](points[name]).up
      tops.set(name, top - base <= FLAT_SIDE ? base : top)
    }
  const at = (name: number, y: number) => new Vector3(points[name].x, y, points[name].z)
  const triangles: Triangle[] = []
  for (const { corners: [a, b, c], side } of tiles) {
    // The shingles as on the whole cone: round it along the eave, up to the tip.
    const uv = (corner: Vector3): [number, number] => {
      const { up: toTip, along } = sides[side](corner)
      return [((side + along) / ring.length) * around, down * (1 - toTip)]
    }
    triangles.push({ corners: [at(a, tops.get(a)!), at(c, tops.get(c)!), at(b, tops.get(b)!)], group: GABLE_SLOPES, uv })
    triangles.push({ corners: [at(a, base), at(b, base), at(c, base)], group: GABLE_SLOPES, uv: () => [0, 0] })
  }
  for (const [a, b] of edges) {
    const p = points[a]
    // The eave's own edges have nothing upright.
    const [topA, topB] = [tops.get(a)!, tops.get(b)!]
    const uv = (corner: Vector3): [number, number] => [Math.hypot(corner.x - p.x, corner.z - p.z) / SHINGLE_TILE, (corner.y - base) / SHINGLE_TILE]
    if (topB > base) triangles.push({ corners: [at(a, base), at(b, topB), at(b, base)], group: GABLE_SLOPES, uv })
    if (topA > base) triangles.push({ corners: [at(a, base), at(a, topA), at(b, topB)], group: GABLE_SLOPES, uv })
  }
  return triangles
}

/** R2: a cone's one support, the furthest outer face of its arcs' walls (SPEC R2 rule P6); half a plain wall with none. */
export const coneSupport = (faces?: readonly EdgeFace[]): number => (faces?.length ? Math.max(...faces.map((face) => face.outer)) : HALF_WALL)

/**
 * What shape a roof is drawn as. While a drag has broken a cone's circle or left
 * a gable without 4 points, its outline is drawn as a slab instead.
 */
export function drawnStyle(roof: Pick<RoofShape, 'style' | 'nodes' | 'bulges'>): RoofStyle {
  if (roof.style === 'cone') return circleOf(roof.nodes, roof.bulges) ? 'cone' : 'flat'
  // A gable off its rectangle (a node mid-drag) still draws as a gable, as it did in v1,
  // unless two neighbouring points are together: then it has no ridge direction. A shed and a butterfly are
  // drawn from the same frame, so they go the same way (SPEC v15 rules 13, 14).
  if ((roof.style === 'gable' || roof.style === 'shed' || roof.style === 'butterfly') && roof.nodes.length === 4) {
    return sampleOutline(roof.nodes, [0, 0, 0, 0]).length === 4 ? roof.style : 'flat'
  }
  // v15: a hip needs its skeleton; an outline that cannot carry one (a curve, two points together) draws flat.
  if (roof.style === 'hip') return hipFits(roof.nodes, roof.bulges) ? 'hip' : 'flat'
  // v17: a mansard stands on any outline a hip does (SPEC v17 rule 11).
  if (roof.style === 'mansard') return hipFits(roof.nodes, roof.bulges) ? 'mansard' : 'flat'
  return 'flat'
}

/** True for the styles drawn as slopes over upright ends: the pieces a cut, the ends' texture and the walls read. */
export const isPitched = (style: RoofStyle): boolean => style !== 'flat'

/**
 * A flat roof on a level with another level above is that level's terrace: it sits on the wall tops
 * like the slab of the level above, [base, base + thickness], and its edge reaches this far past
 * the outer wall face. v43 (SPEC v43 J3): none. The slab beside it now reaches the face exactly, so the
 * terrace's edge lies flush with it and with the wall below, one face where it was a 4 mm step; the walls
 * standing on it give way to it as they do to a slab (wallRests). RoofMeshes and flatRoofOutline both
 * read it, so they keep one rule.
 */
export const HUNG_ROOF_PROUD = 0

/**
 * A roof's geometry on the level whose top is `top`; left out, the ground floor's wall top. Every roof's
 * underside stays on its base (`top + baseOffset`) and the thickness grows upward. `underLevel`: another
 * level stands on the roof's level, so a flat roof is its terrace and its edge keeps clear of the walls.
 */
export function roofGeometry(
  drawnRoof: RoofShape,
  top = WALL_HEIGHT,
  underLevel = false,
  supports?: readonly number[],
  /** v15: the "up to roof" walls of the roof's level (raisedRuns); left out, none */
  raised?: readonly RaisedRun[],
  /** v17: the plan footprints of the roof's dormers (dormerFootprints), taken out of its slopes; left out, none */
  holes: readonly Vec2[][] = [],
  /** R2: per edge, the faces of the wall a pitched roof is built on (pitchedEdgeFaces); left out, plain walls */
  faces?: readonly EdgeFace[],
  /** R3 corners, flat only: the walls' joined corners at its sharp walled corners (flatCornerWalls); left out, none */
  corners?: readonly (readonly Vec2[] | null)[],
  /** v42 (F5), flat only: where something else is drawn instead (roofCuts); left out, none */
  cuts?: readonly (readonly Vec2[])[],
  /** v46 (SPEC v46 rule 19), flat only: what its rounded corners keep covered (roofCover); left out, nothing */
  cover?: readonly (readonly Vec2[])[],
): BufferGeometry {
  const style = drawnStyle(drawnRoof)
  const roof = style === 'flat' ? drawnRoof : asBuilt(drawnRoof, faces)
  const build = { ...roof, top, proud: underLevel && style === 'flat' ? HUNG_ROOF_PROUD : 0, supports, corners, cuts, cover, raised, faces: builtFaces(roof, faces) }
  if (style === 'gable') {
    const { slopes, ends } = gableSolids(roof, build, holes, faces)
    return buildGeometry([...slopes.flat(), ...ends.flatMap((end) => end.faces)])
  }
  const pieces = pitchedPiecesOf(roof, top, faces)
  if (pieces) {
    const { slopes, ends } = pitchedSolids(pieces, raised, holes)
    return buildGeometry([...slopes.flat(), ...ends.flatMap((end) => end.faces)])
  }
  if (style === 'cone') return coneRoofGeometry(circleOf(roof.nodes, roof.bulges)!, roof.pitchDeg, build)
  return flatRoofGeometry(roof.nodes, build)
}

/** A group that only closes a gable end's solid for a cut, never drawn (SPEC v14 rule 17). */
export const GABLE_END_CLOSING = 2

/** One closed solid of a roof, cut on its own: the faces a cut opens take `faceGroup`; `hiddenGroup` is never drawn. */
export interface RoofCutPiece {
  solid: BufferGeometry
  faceGroup: number
  hiddenGroup?: number
}

/**
 * A roof's geometry as the closed solids a cut needs (SPEC v14 rule 17), in world space as roofGeometry draws it.
 * A flat roof and a cone are one solid as drawn; the opened faces take a flat roof's edge (its trim) and a cone's
 * slope. A gable is four: its two slopes, which overlap at the ridge and so cannot be one solid, each opened in
 * the slope's finish; and its two ends, which are only a wall end's two faces, closed here along their outline
 * by faces that are not drawn, each opened in the end's finish.
 */
export function roofCutPieces(
  drawnRoof: RoofShape,
  drawn: BufferGeometry,
  top = WALL_HEIGHT,
  raised?: readonly RaisedRun[],
  /** v17: the dormers' footprints, as roofGeometry takes them */
  holes: readonly Vec2[][] = [],
  /** R2: the faces of the walls a pitched roof is built on, as roofGeometry takes them */
  faces?: readonly EdgeFace[],
  /** v43 (SPEC v43 J2): the runs the ends' faces take u from, as the roof drawn whole */
  place: UprightPlace = {},
): RoofCutPiece[] {
  const style = drawnStyle(drawnRoof)
  const roof = style === 'flat' ? drawnRoof : asBuilt(drawnRoof, faces)
  if (style === 'flat') return [{ solid: drawn, faceGroup: SLAB_TRIM }]
  if (style === 'cone') return [{ solid: drawn, faceGroup: GABLE_SLOPES }]
  // v15: a shed, butterfly or hip is a solid per slope and one per strip of its ends, as a gable is.
  const pitched = pitchedPiecesOf(roof, top, faces)
  const gable = { ...roof, top, raised, faces: builtFaces(roof, faces) }
  const { slopes, ends } = pitched ? pitchedSolids(pitched, raised, holes) : gableSolids(roof, gable, holes, faces)
  return [
    ...slopes.map((slope) => ({ solid: buildGeometry(slope), faceGroup: GABLE_SLOPES })),
    ...ends.map((end) => ({ solid: uprightFaceUVs(buildGeometry([...end.faces, ...endClosing(end)]), GABLE_ENDS, place), faceGroup: GABLE_ENDS, hiddenGroup: GABLE_END_CLOSING })),
  ]
}

/** The faces that close a gable end between its outer and inner faces, one quad per edge of its outline, facing out. */
function endClosing({ outer, inner }: GableEnd): Triangle[] {
  const centre = outer.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(outer.length)
  const through = inner[0].clone().sub(outer[0])
  const uv = () => [0, 0] as [number, number]
  return outer.flatMap((p, i) => {
    const j = (i + 1) % outer.length
    const q = outer[j]
    // Inner rings run the same way round: both go left, right, then up to the ridge.
    const [pIn, qIn] = [inner[i], inner[j]]
    const outward = q.clone().sub(p).cross(through)
    if (outward.dot(p.clone().sub(centre)) < 0) outward.negate()
    return [
      { corners: [p, q, qIn], outward, group: GABLE_END_CLOSING, uv },
      { corners: [p, qIn, pIn], outward, group: GABLE_END_CLOSING, uv },
    ] as Triangle[]
  })
}

/** True when a style can be chosen for this outline at all. */
export function styleFits(style: RoofStyle, nodes: readonly Vec2[], bulges: readonly number[]): boolean {
  if (style === 'flat') return true
  if (style === 'cone') return circleOf(nodes, bulges) !== null
  if (style === 'hip' || style === 'mansard') return hipFits(nodes, bulges)
  // A gable, a shed and a butterfly all stand on a rectangle.
  return isStraightRectangle(nodes, bulges)
}

/** Flat-shaded, with each face's winding fixed so its normal points where the face should. */
function buildGeometry(triangles: readonly Triangle[]): BufferGeometry {
  const positions: number[] = []
  const uvs: number[] = []
  const groups: { start: number; count: number; index: number }[] = []

  for (const triangle of triangles) {
    const [a, b, c] = triangle.corners
    const normal = b.clone().sub(a).cross(c.clone().sub(a))
    const flip = triangle.outward !== undefined && normal.dot(triangle.outward) < 0
    const ordered = flip ? [a, c, b] : [a, b, c]
    for (const corner of ordered) {
      positions.push(corner.x, corner.y, corner.z)
      uvs.push(...triangle.uv(corner))
    }
    const last = groups.at(-1)
    if (last && last.index === triangle.group) last.count += 3
    else groups.push({ start: positions.length / 3 - 3, count: 3, index: triangle.group })
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  for (const group of groups) geometry.addGroup(group.start, group.count, group.index)
  geometry.computeVertexNormals()
  return geometry
}

/** A line round an outline, lifted like its fill, so that it does not flicker along the walls' tops. */
export function roofLine({ nodes, bulges }: { nodes: readonly Vec2[]; bulges: readonly number[] }, y: number): [number, number, number][] {
  const ring = sampleOutline(nodes, bulges)
  return [...ring, ring[0]].map((p) => [p.x, y + FILL_LIFT, p.z])
}
