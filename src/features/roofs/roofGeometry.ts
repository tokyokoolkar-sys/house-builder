// Roof meshes as geometry, built from the pure outline and frame in geometry.ts.
// Both builders work on the x/z plane and lift the result into place; the
// shape-to-world mapping is explained where the slab is turned flat.
import { BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Shape, ShapeGeometry, Vector2, Vector3 } from 'three'
import { ROOF_OVERHANG, WALL_HEIGHT, WALL_THICKNESS } from '../../core/constants'
import type { Vec2 } from '../../core/types'
import { gableFrame, offsetPolygon } from './geometry'

/** the flat slab's thickness, sitting on the wall tops */
export const FLAT_THICKNESS = 0.2
/** the gable slopes' thickness, measured across the slope */
export const SLOPE_THICKNESS = 0.08
/** how far above the wall tops the preview fill sits, so it does not z-fight the slab */
export const FILL_LIFT = 0.005
/** metres covered by one repeat of the shingle texture */
export const SHINGLE_TILE = 0.5

/** Group indices, so each part of a geometry can take its own material. */
export const SLAB_CAPS = 0
export const SLAB_TRIM = 1
export const GABLE_SLOPES = 0
export const GABLE_ENDS = 1

/**
 * A flat slab: the outline pushed out by the overhang, extruded upward from the
 * wall tops. Its trim (the sides) is group 1, its top and bottom group 0.
 */
export function flatRoofGeometry(nodes: readonly Vec2[]): BufferGeometry {
  // A shape point (x, y) becomes world (x, 0, -y) once the extrusion is turned
  // flat below, so the outline is passed in as (x, -z).
  const outline = offsetPolygon(nodes, ROOF_OVERHANG).map((p) => new Vector2(p.x, -p.z))
  const geometry = new ExtrudeGeometry(new Shape(outline), { depth: FLAT_THICKNESS, bevelEnabled: false })
  // Rotating by -90° about x maps the extrusion's depth onto world height.
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, WALL_HEIGHT, 0)
  return geometry
}

/** A flat, translucent fill of an outline, lifted just above the wall tops. */
export function outlineFillGeometry(nodes: readonly Vec2[]): BufferGeometry {
  // Same shape-to-world mapping as the slab, so the fill matches the roof's footprint.
  const geometry = new ShapeGeometry(new Shape(nodes.map((p) => new Vector2(p.x, -p.z))))
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, WALL_HEIGHT + FILL_LIFT, 0)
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
export function gableRoofGeometry(nodes: readonly Vec2[], pitchDeg: number, ridgeAlongFirstEdge: boolean): BufferGeometry {
  const frame = gableFrame(nodes, pitchDeg, ridgeAlongFirstEdge)
  const { centre, axis, across, halfAlong, halfAcross } = frame
  const pitch = (pitchDeg * Math.PI) / 180
  const sin = Math.sin(pitch)
  const cos = Math.cos(pitch)
  const tan = Math.tan(pitch)
  const up = new Vector3(0, 1, 0)
  // The ridge as built: the frame's ridge, raised so the slopes clear the walls.
  const ridgeHeight = frame.ridgeHeight + gableLift(pitchDeg)

  // The overhang runs past the walls along the ridge and across the eaves.
  const reachAlong = halfAlong + ROOF_OVERHANG
  const reachAcross = halfAcross + ROOF_OVERHANG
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
  // faces, from the wall tops up to the slopes' underside. The lift puts that underside
  // exactly at WALL_HEIGHT over the walls' outer corners, so each end is a triangle.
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
        point(-wide, along, WALL_HEIGHT),
        point(wide, along, WALL_HEIGHT),
        point(0, along, apexHeight),
      ]
      triangles.push({ corners, outward: facing, group: GABLE_ENDS, uv: () => [0, 0] })
    }
  }

  return buildGeometry(triangles)
}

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
