// Roof meshes as geometry, built from the pure outline and frame.
// The builders work on the x/z plane and lift the result into place; the
// shape-to-world mapping is explained where the slab is turned flat.
import { BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Shape, ShapeGeometry, Vector2, Vector3 } from 'three'
import { ROOF_OVERHANG, ROOF_SLAB_DEFAULT, WALL_HEIGHT, WALL_THICKNESS } from '../../core/constants'
import type { RoofShape, RoofStyle, Vec2 } from '../../core/types'
import { gableFrame, gableOverhangs } from './geometry'
import { uprightFaceUVs } from '../finishes/uv'
import { circleOf, isStraightRectangle, offsetOutline, sampleOutline } from './outline'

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
export type RoofBuild = Partial<Pick<RoofShape, 'bulges' | 'overhangs' | 'pitchDegB' | 'baseOffset' | 'slabThickness'>> & {
  /** the level top the roof sits on, in the house; a roof on the ground floor sits on the wall top */
  top?: number
  /** flat only: metres the edge reaches past the overhang, to keep it out of a wall face's plane */
  proud?: number
  /**
   * flat only: per edge, how far out from the drawn line the face of what holds it up lies
   * (`edgeSupports`). Left out, a wall under every edge.
   */
  supports?: readonly number[]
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
  } = build
  // A shape point (x, y) becomes world (x, 0, -y) once the extrusion is turned
  // flat below, so the outline is passed in as (x, -z).
  const outline = offsetOutline(
    nodes,
    bulges,
    overhangs.map((overhang, i) => reachFromOutline(overhang, supports?.[i]) + proud),
  ).map((p) => new Vector2(p.x, -p.z))
  // A drag can fold the whole outline onto one point; there is then nothing to draw.
  // It still has a position attribute: the selection outline and raycasting read it.
  if (outline.length < 3) return new BufferGeometry().setAttribute('position', new Float32BufferAttribute([], 3))
  const geometry = new ExtrudeGeometry(new Shape(outline), { depth: slabThickness, bevelEnabled: false })
  // Rotating by -90° about x maps the extrusion's depth onto world height.
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, top + baseOffset, 0)
  return geometry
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
  /** the direction this face must point; its winding is fixed to match */
  outward: Vector3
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

/** One gable end: its two faces (outside, then inside), and its outline on each, in order round it. */
interface GableEnd {
  faces: Triangle[]
  outer: Vector3[]
  inner: Vector3[]
}

/** A gable's triangles as the closed solids they make: each slope a thin box, each end the faces of a wall's end. */
function gablePieces(
  nodes: readonly Vec2[],
  pitchDeg: number,
  ridgeAlongFirstEdge: boolean,
  { overhangs = nodes.map(() => ROOF_OVERHANG), pitchDegB = pitchDeg, baseOffset = 0, top = WALL_HEIGHT }: RoofBuild = {},
): { slopes: [Triangle[], Triangle[]]; ends: GableEnd[] } {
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

    const r0 = ridgeEnd(-reachAlong[0])
    const r1 = ridgeEnd(reachAlong[1])
    const e0 = eaveEnd(-reachAlong[0])
    const e1 = eaveEnd(reachAlong[1])
    // Top and bottom faces, then the four edges: ridge, eave and both ends.
    quad(r0, r1, e1, e0, normal, GABLE_SLOPES, uv)
    quad(r0.clone().add(thick), e0.clone().add(thick), e1.clone().add(thick), r1.clone().add(thick), normal.clone().negate(), GABLE_SLOPES, uv)
    quad(r0, r1, r1.clone().add(thick), r0.clone().add(thick), acrossV.clone().multiplyScalar(-s), GABLE_SLOPES, uv)
    quad(e0, e1, e1.clone().add(thick), e0.clone().add(thick), acrossV.clone().multiplyScalar(s), GABLE_SLOPES, uv)
    quad(r0, e0, e0.clone().add(thick), r0.clone().add(thick), axisV.clone().negate(), GABLE_SLOPES, uv)
    quad(r1, e1, e1.clone().add(thick), r1.clone().add(thick), axisV.clone(), GABLE_SLOPES, uv)
  }

  // The gable ends continue the end walls: as thick as a wall and flush with both its
  // faces, from the roof's base up to the slopes' underside. The lift puts that underside
  // exactly at the base over the walls' outer corners, so each end is a triangle, or when the
  // pitches differ a triangle with a sliver beside the apex, where the two undersides meet the ridge
  // at different heights.
  const halfWall = WALL_THICKNESS / 2
  const wide = halfAcross + halfWall
  const [apexA, apexB] = pitches.map((pitch) => ridgeHeight - SLOPE_THICKNESS / Math.cos(pitch))
  const ends: GableEnd[] = []
  for (const s of [-1, 1]) {
    const outward = axisV.clone().multiplyScalar(s)
    const end: GableEnd = { faces: [], outer: [], inner: [] }
    ends.push(end)
    triangles = end.faces
    for (const [along, facing] of [
      [s * (halfAlong + halfWall), outward],
      [s * (halfAlong - halfWall), outward.clone().negate()],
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

  return { slopes, ends }
}

/**
 * A cone from the outline's circle, pushed out by the overhang, up to an apex over
 * its centre, closed underneath by a flat disc at the roof's base.
 */
export function coneRoofGeometry(
  circle: { center: Vec2; radius: number },
  pitchDeg: number,
  { overhangs = [ROOF_OVERHANG], baseOffset = 0, top = WALL_HEIGHT }: RoofBuild = {},
): BufferGeometry {
  const { center } = circle
  // A cone has one overhang: every edge alike, and the widest if they ever differ.
  const radius = circle.radius + reachFromOutline(Math.max(...overhangs))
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
 * What shape a roof is drawn as. While a drag has broken a cone's circle or left
 * a gable without 4 points, its outline is drawn as a slab instead.
 */
export function drawnStyle(roof: RoofShape): RoofStyle {
  if (roof.style === 'cone') return circleOf(roof.nodes, roof.bulges) ? 'cone' : 'flat'
  // A gable off its rectangle (a node mid-drag) still draws as a gable, as it did in v1,
  // unless two neighbouring points are together: then it has no ridge direction.
  // v15 track F: hip, shed and butterfly are drawn, and their surfaces read, as a gable until track F replaces them.
  if ((roof.style === 'gable' || roof.style === 'hip' || roof.style === 'shed' || roof.style === 'butterfly') && roof.nodes.length === 4) {
    return sampleOutline(roof.nodes, [0, 0, 0, 0]).length === 4 ? 'gable' : 'flat'
  }
  return 'flat'
}

/**
 * A flat roof on a level with another level above is that level's terrace: it sits on the wall tops
 * like the slab of the level above, [base, base + thickness], and its edge reaches this far past
 * the outer wall face. Flush, it would lie in the plane of the wall below; at the upper slab's
 * SLAB_PROUD it would lie in the slab's.
 */
export const HUNG_ROOF_PROUD = 0.004

/**
 * A roof's geometry on the level whose top is `top`; left out, the ground floor's wall top. Every roof's
 * underside stays on its base (`top + baseOffset`) and the thickness grows upward. `underLevel`: another
 * level stands on the roof's level, so a flat roof is its terrace and its edge keeps clear of the walls.
 */
export function roofGeometry(roof: RoofShape, top = WALL_HEIGHT, underLevel = false, supports?: readonly number[]): BufferGeometry {
  const style = drawnStyle(roof)
  const build = { ...roof, top, proud: underLevel && style === 'flat' ? HUNG_ROOF_PROUD : 0, supports }
  if (style === 'gable') return gableRoofGeometry(roof.nodes, roof.pitchDeg, roof.ridgeAlongFirstEdge, build)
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
export function roofCutPieces(roof: RoofShape, drawn: BufferGeometry, top = WALL_HEIGHT): RoofCutPiece[] {
  const style = drawnStyle(roof)
  if (style === 'flat') return [{ solid: drawn, faceGroup: SLAB_TRIM }]
  if (style === 'cone') return [{ solid: drawn, faceGroup: GABLE_SLOPES }]
  const { slopes, ends } = gablePieces(roof.nodes, roof.pitchDeg, roof.ridgeAlongFirstEdge, { ...roof, top })
  return [
    ...slopes.map((slope) => ({ solid: buildGeometry(slope), faceGroup: GABLE_SLOPES })),
    ...ends.map((end) => ({ solid: uprightFaceUVs(buildGeometry([...end.faces, ...endClosing(end)]), GABLE_ENDS), faceGroup: GABLE_ENDS, hiddenGroup: GABLE_END_CLOSING })),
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
export const styleFits = (style: RoofStyle, nodes: readonly Vec2[], bulges: readonly number[]): boolean =>
  style === 'flat' || (style === 'gable' ? isStraightRectangle(nodes, bulges) : circleOf(nodes, bulges) !== null)

/** Flat-shaded, with each face's winding fixed so its normal points where the face should. */
function buildGeometry(triangles: readonly Triangle[]): BufferGeometry {
  const positions: number[] = []
  const uvs: number[] = []
  const groups: { start: number; count: number; index: number }[] = []

  for (const triangle of triangles) {
    const [a, b, c] = triangle.corners
    const normal = b.clone().sub(a).cross(c.clone().sub(a))
    const flip = normal.dot(triangle.outward) < 0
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
