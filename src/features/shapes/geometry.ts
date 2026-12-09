// A free shape's solid (SPEC v10 "Shape geometry (local frame)" and "Pose"). The local solids are indexed,
// closed and watertight, every seam sharing its vertices, because that is what the cut (manifold) needs.
// Local frame: x = width, y = up, z = depth, centred on x and z, the bottom at y = 0.
import { BufferAttribute, BufferGeometry, Matrix4, ShapeUtils, Vector2 } from 'three'
import { WALL_THICKNESS } from '../../core/constants'
import { levelBase } from '../../core/levels'
import type { FreeShape, HouseDoc, Vec2 } from '../../core/types'
import { arcLength, pointAt, tangentAt } from '../walls/arc'

/** segments around a cylinder, cone or sphere: round to the eye at 1 m */
export const ROUND_SEGMENTS = 32
/** a sphere's rings from pole to pole */
export const SPHERE_RINGS = 16
/** how far a cut prism reaches out past its wall face, so the hole it opens has no skin left */
export const CUT_PRISM_OVERSHOOT = 0.01

/** Positions and triangles under construction; triangles are counter-clockwise seen from outside. */
interface Solid {
  positions: number[]
  indices: number[]
}

function toGeometry({ positions, indices }: Solid): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setIndex(indices)
  return geometry
}

/** Twice the signed area of a closed outline in its own plane; > 0 when counter-clockwise. */
function twiceArea(points: readonly Vector2[]): number {
  let twice = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    twice += a.x * b.y - b.x * a.y
  }
  return twice
}

/** An outline in the x/y plane, extruded along z from z0 to z1 (z0 < z1). Both caps share the side's vertices. */
function extrudeAlongZ(outline: readonly Vector2[], z0: number, z1: number): Solid {
  // Counter-clockwise seen from +z, so the side faces below point outward.
  const points = twiceArea(outline) < 0 ? [...outline].reverse() : [...outline]
  const n = points.length
  const positions: number[] = []
  for (const z of [z0, z1]) for (const p of points) positions.push(p.x, p.y, z)
  const indices: number[] = []
  for (const [a, b, c] of ShapeUtils.triangulateShape(points.map((p) => p.clone()), [])) {
    // Earcut keeps the outline's winding: the far cap faces +z as listed, the near cap is turned round.
    const ccw = (points[b].x - points[a].x) * (points[c].y - points[a].y) - (points[b].y - points[a].y) * (points[c].x - points[a].x) > 0
    const [p, q] = ccw ? [b, c] : [c, b]
    indices.push(n + a, n + p, n + q, a, q, p)
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    indices.push(i, j, n + j, i, n + j, n + i)
  }
  return { positions, indices }
}

/**
 * A solid of revolution about y: `profile` runs bottom to top as (radius scale, height); a radius of 0 is a pole,
 * one vertex. The radius scales to the ellipse rx by rz.
 */
function lathe(profile: readonly [number, number][], rx: number, rz: number): Solid {
  const positions: number[] = []
  const rings: number[][] = profile.map(([r, y]) => {
    if (r === 0) {
      positions.push(0, y, 0)
      return [positions.length / 3 - 1]
    }
    return Array.from({ length: ROUND_SEGMENTS }, (_, j) => {
      const angle = (j / ROUND_SEGMENTS) * Math.PI * 2
      positions.push(rx * r * Math.cos(angle), y, rz * r * Math.sin(angle))
      return positions.length / 3 - 1
    })
  })
  const indices: number[] = []
  const at = (ring: number[], j: number) => ring[ring.length === 1 ? 0 : j % ROUND_SEGMENTS]
  for (let k = 0; k + 1 < rings.length; k++) {
    const [low, high] = [rings[k], rings[k + 1]]
    for (let j = 0; j < ROUND_SEGMENTS; j++) {
      const [a, b, c, d] = [at(low, j), at(low, j + 1), at(high, j), at(high, j + 1)]
      // A pole collapses one of the quad's two triangles.
      if (low.length > 1) indices.push(a, c, b)
      if (high.length > 1) indices.push(b, c, d)
    }
  }
  return { positions, indices }
}

const rectangle = (width: number, height: number) => [
  new Vector2(-width / 2, 0),
  new Vector2(width / 2, 0),
  new Vector2(width / 2, height),
  new Vector2(-width / 2, height),
]

/** The outline of a prism in its local x/y plane: x along the face, y up from its lowest point. */
export function prismOutline(outline: readonly Vec2[]): Vector2[] {
  const lowest = Math.min(...outline.map((p) => p.z))
  return outline.map((p) => new Vector2(p.x, p.z - lowest))
}

/** The shape's solid in its own frame: indexed, closed, watertight, positions only. */
export function shapeLocalGeometry(shape: FreeShape): BufferGeometry {
  const { x, y, z } = shape.size
  switch (shape.kind) {
    case 'box':
      return toGeometry(extrudeAlongZ(rectangle(x, y), -z / 2, z / 2))
    case 'wedge': {
      // The side profile (full height at -z, nothing at +z), extruded along x: built along z and turned a
      // quarter about y, which takes the profile's -x to +z.
      const profile = [new Vector2(z / 2, 0), new Vector2(-z / 2, 0), new Vector2(z / 2, y)]
      return toGeometry(extrudeAlongZ(profile, -x / 2, x / 2)).applyMatrix4(new Matrix4().makeRotationY(Math.PI / 2))
    }
    case 'cylinder':
      return toGeometry(lathe([[0, 0], [1, 0], [1, y], [0, y]], x / 2, z / 2))
    case 'cone':
      return toGeometry(lathe([[0, 0], [1, 0], [0, y]], x / 2, z / 2))
    case 'sphere': {
      const profile = Array.from({ length: SPHERE_RINGS + 1 }, (_, k): [number, number] => {
        const polar = (k / SPHERE_RINGS) * Math.PI
        // Exact zeros at the poles, so each is one vertex.
        return [k === 0 || k === SPHERE_RINGS ? 0 : Math.sin(polar), (y / 2) * (1 - Math.cos(polar))]
      })
      return toGeometry(lathe(profile, x / 2, z / 2))
    }
    case 'prism': {
      // A solid stands out of its face (+z); a cut goes into the wall (-z) and a little past the face.
      const outline = prismOutline(shape.outline ?? [])
      return toGeometry(shape.mode === 'solid' ? extrudeAlongZ(outline, 0, z) : extrudeAlongZ(outline, -z, CUT_PRISM_OVERSHOOT))
    }
  }
}

/** Where an attached shape sits on its wall: its plan point and the yaw that lays local +x along the wall. */
function onWall(doc: HouseDoc, shape: FreeShape): { at: Vec2; yaw: number } | null {
  const wall = shape.attach && doc.walls[shape.attach.wallId]
  if (!shape.attach || !wall) return null
  const { offset, side } = shape.attach
  const along = Math.min(arcLength(wall), Math.max(0, offset))
  const centre = pointAt(wall, along)
  const tangent = tangentAt(wall, along)
  // Local +x along a→b puts local +z out of the wall's right side (the left normal is (t.z, -t.x)).
  const yaw = Math.atan2(-tangent.z, tangent.x)
  if (shape.kind !== 'prism') return { at: centre, yaw }
  // A prism stands on the face of its side, local +z out of it; on the left that is the wall turned round.
  const out = side === 'right' ? { x: -tangent.z, z: tangent.x } : { x: tangent.z, z: -tangent.x }
  const half = WALL_THICKNESS / 2
  return { at: { x: centre.x + out.x * half, z: centre.z + out.z * half }, yaw: side === 'right' ? yaw : yaw + Math.PI }
}

/**
 * The shape's pose: translate(at, levelBase + lift) · rotateY(yaw) · rotateX(pitch) · rotateZ(roll), so tilting
 * turns about the bottom centre. An attached shape takes `at` and the yaw from its wall; a shape whose wall is
 * gone stands where it is stored.
 */
export function shapePose(doc: HouseDoc, shape: FreeShape): Matrix4 {
  const placed = onWall(doc, shape)
  const at = placed?.at ?? shape.at
  const yaw = placed?.yaw ?? shape.rotation.yaw
  return new Matrix4()
    .makeTranslation(at.x, levelBase(doc, shape.levelId) + shape.lift, at.z)
    .multiply(new Matrix4().makeRotationY(yaw))
    .multiply(new Matrix4().makeRotationX(shape.rotation.pitch))
    .multiply(new Matrix4().makeRotationZ(shape.rotation.roll))
}

/** The shape's solid where it stands in the house. */
export function shapeWorldGeometry(doc: HouseDoc, shape: FreeShape): BufferGeometry {
  return shapeLocalGeometry(shape).applyMatrix4(shapePose(doc, shape))
}
