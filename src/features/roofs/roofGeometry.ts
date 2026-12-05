// Roof meshes as geometry, built from the pure outline and frame.
// The builders work on the x/z plane and lift the result into place; the
// shape-to-world mapping is explained where the slab is turned flat.
import { BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Shape, ShapeGeometry, Vector2, Vector3 } from 'three'
import { ROOF_OVERHANG, ROOF_SLAB_DEFAULT, WALL_HEIGHT, WALL_THICKNESS } from '../../core/constants'
import type { RoofShape, RoofStyle, Vec2 } from '../../core/types'
import { gableFrame } from './geometry'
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
export type RoofBuild = Partial<Pick<RoofShape, 'bulges' | 'overhang' | 'baseOffset' | 'slabThickness'>> & {
  /** the level top the roof sits on, in the house; a roof on the ground floor sits on the wall top */
  top?: number
  /** flat only: metres the edge reaches past the overhang, to keep it out of a wall face's plane */
  proud?: number
}

/**
 * How far the roof's edge sits from its outline. The overhang is measured from the outer
 * wall face, so 0 is flush with it: half a wall thickness out from the outline.
 */
export const reachFromOutline = (overhang: number): number => overhang + WALL_THICKNESS / 2

/**
 * A flat slab: the outline pushed out by the overhang, extruded upward from the
 * roof's base. Its trim (the sides) is group 1, its top and bottom group 0.
 */
export function flatRoofGeometry(nodes: readonly Vec2[], build: RoofBuild = {}): BufferGeometry {
  const {
    bulges = nodes.map(() => 0),
    overhang = ROOF_OVERHANG,
    baseOffset = 0,
    slabThickness = FLAT_THICKNESS,
    top = WALL_HEIGHT,
    proud = 0,
  } = build
  // A shape point (x, y) becomes world (x, 0, -y) once the extrusion is turned
  // flat below, so the outline is passed in as (x, -z).
  const outline = offsetOutline(nodes, bulges, reachFromOutline(overhang) + proud).map((p) => new Vector2(p.x, -p.z))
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
 * Two thin slopes meeting at the ridge, each overhanging the walls, and the two
 * chalk gable ends that fill the space under the slope tops over the wall rectangle.
 */
export function gableRoofGeometry(
  nodes: readonly Vec2[],
  pitchDeg: number,
  ridgeAlongFirstEdge: boolean,
  { overhang = ROOF_OVERHANG, baseOffset = 0, top = WALL_HEIGHT }: RoofBuild = {},
): BufferGeometry {
  const base = top + baseOffset
  const frame = gableFrame(nodes, pitchDeg, ridgeAlongFirstEdge, base)
  const { centre, axis, across, halfAlong, halfAcross } = frame
  const pitch = (pitchDeg * Math.PI) / 180
  const sin = Math.sin(pitch)
  const cos = Math.cos(pitch)
  const tan = Math.tan(pitch)
  const up = new Vector3(0, 1, 0)
  // The ridge as built: the frame's ridge, raised so the slopes clear the walls.
  const ridgeHeight = frame.ridgeHeight + gableLift(pitchDeg)

  // The overhang runs past the walls along the ridge and across the eaves.
  const reachAlong = halfAlong + reachFromOutline(overhang)
  const reachAcross = halfAcross + reachFromOutline(overhang)
  // Same pitch as the roof, so the eave dips below the wall top by the overhang.
  const point = (across_: number, along: number, height: number) =>
    new Vector3(
      centre.x + across.x * across_ + axis.x * along,
      height,
      centre.z + across.z * across_ + axis.z * along,
    )
  const axisV = new Vector3(axis.x, 0, axis.z)
  const acrossV = new Vector3(across.x, 0, across.z)
  const centreV = new Vector3(centre.x, 0, centre.z)

  const triangles: Triangle[] = []
  const quad = (a: Vector3, b: Vector3, c: Vector3, d: Vector3, outward: Vector3, group: number, uv: Triangle['uv']) => {
    triangles.push({ corners: [a, b, c], outward, group, uv }, { corners: [a, c, d], outward, group, uv })
  }

  for (const s of [-1, 1]) {
    const ridgeEnd = (along: number) => point(0, along, ridgeHeight)
    const eaveEnd = (along: number) => point(s * reachAcross, along, ridgeHeight - reachAcross * tan)
    // Each slope's surface normal, and the direction straight down its face.
    const normal = acrossV.clone().multiplyScalar(s * sin).add(up.clone().multiplyScalar(cos))
    const downSlope = acrossV.clone().multiplyScalar(s * cos).add(up.clone().multiplyScalar(-sin))
    const uv = (p: Vector3) => {
      const rel = p.clone().sub(centreV)
      return [rel.dot(axisV) / SHINGLE_TILE, rel.dot(downSlope) / SHINGLE_TILE] as [number, number]
    }
    const thick = normal.clone().multiplyScalar(-SLOPE_THICKNESS)

    const r0 = ridgeEnd(-reachAlong)
    const r1 = ridgeEnd(reachAlong)
    const e0 = eaveEnd(-reachAlong)
    const e1 = eaveEnd(reachAlong)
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
  // exactly at the base over the walls' outer corners, so each end is a triangle.
  const halfWall = WALL_THICKNESS / 2
  const wide = halfAcross + halfWall
  const apexHeight = ridgeHeight - SLOPE_THICKNESS / cos
  for (const s of [-1, 1]) {
    const outward = axisV.clone().multiplyScalar(s)
    for (const [along, facing] of [
      [s * (halfAlong + halfWall), outward],
      [s * (halfAlong - halfWall), outward.clone().negate()],
    ] as const) {
      const corners: [Vector3, Vector3, Vector3] = [
        point(-wide, along, base),
        point(wide, along, base),
        point(0, along, apexHeight),
      ]
      triangles.push({ corners, outward: facing, group: GABLE_ENDS, uv: () => [0, 0] })
    }
  }

  return buildGeometry(triangles)
}

/**
 * A cone from the outline's circle, pushed out by the overhang, up to an apex over
 * its centre, closed underneath by a flat disc at the roof's base.
 */
export function coneRoofGeometry(
  circle: { center: Vec2; radius: number },
  pitchDeg: number,
  { overhang = ROOF_OVERHANG, baseOffset = 0, top = WALL_HEIGHT }: RoofBuild = {},
): BufferGeometry {
  const { center } = circle
  const radius = circle.radius + reachFromOutline(overhang)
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
  if (roof.style === 'gable' && roof.nodes.length === 4) {
    return sampleOutline(roof.nodes, [0, 0, 0, 0]).length === 4 ? 'gable' : 'flat'
  }
  return 'flat'
}

/**
 * A flat roof on a level with another level above is that level's terrace: it hangs
 * like the upper slab, its top this far above the level top. That covers the walls'
 * tops below and stays under the upper level's floor (AUTO_FLOOR_Y), so neither flickers.
 */
export const HUNG_ROOF_LIFT = 0.005
/**
 * And its edge reaches this far past the outer wall face. Flush, it would lie in the
 * plane of the wall below; at the upper slab's SLAB_PROUD it would lie in the slab's.
 */
export const HUNG_ROOF_PROUD = 0.004

/** How far a roof's base sits below its level top: a hung flat roof's thickness less its lift, else 0. */
export function roofSink(roof: RoofShape, underLevel: boolean): number {
  return underLevel && drawnStyle(roof) === 'flat' ? roof.slabThickness - HUNG_ROOF_LIFT : 0
}

/**
 * A roof's geometry on the level whose top is `top`; left out, the ground floor's wall top.
 * `underLevel`: another level stands on the roof's level, so a flat roof hangs (`roofSink`).
 */
export function roofGeometry(roof: RoofShape, top = WALL_HEIGHT, underLevel = false): BufferGeometry {
  const style = drawnStyle(roof)
  const hung = underLevel && style === 'flat'
  const build = { ...roof, top: top - roofSink(roof, underLevel), proud: hung ? HUNG_ROOF_PROUD : 0 }
  if (style === 'gable') return gableRoofGeometry(roof.nodes, roof.pitchDeg, roof.ridgeAlongFirstEdge, build)
  if (style === 'cone') return coneRoofGeometry(circleOf(roof.nodes, roof.bulges)!, roof.pitchDeg, build)
  return flatRoofGeometry(roof.nodes, build)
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
