// A free shape's solid (SPEC v10 "Shape geometry (local frame)" and "Pose"). The local solids are indexed,
// closed and watertight, every seam sharing its vertices, because that is what the cut (manifold) needs.
// Local frame: x = width, y = up, z = depth, centred on x and z, the bottom at y = 0.
import { Box3, BufferAttribute, BufferGeometry, Matrix4, ShapeUtils, Vector2, Vector3 } from 'three'
import { wallSides } from '../../core/wallFaces'
import { levelBase } from '../../core/levels'
import type { FreeShape, HouseDoc, ShapeTurn, Vec2 } from '../../core/types'
import { arcLength, pointAt, tangentAt } from '../walls/arc'
import { bendStep, bent, wrapRadius } from './bend'
import { conePoint, coneStrips, rolled, type OnCone, type Sheet } from './cone'
import { sheetOf, slopeSolid, type SlopeSolid } from './flat'
import { outlineInStrips, welded, type StripsOf } from './strips'

/** segments around a cylinder, cone or sphere: round to the eye at 1 m */
export const ROUND_SEGMENTS = 32
/** a sphere's rings from pole to pole */
export const SPHERE_RINGS = 16
/** how far a cut prism reaches out past its wall face, so the hole it opens has no skin left */
export const CUT_PRISM_OVERSHOOT = 0.01
/** v50: a solid on a curved face starts this far behind it: the wall is drawn as chords, which stand back from its arc by less */
const BENT_ROOT = 0.002
/** v50: one lying on a floor starts further out, past a drawn floor laid over a room's later (FLOOR_Y over AUTO_FLOOR_Y) */
export const FLAT_CUT_OVERSHOOT = 0.02

/** v50: the attribute a bent solid's points before it was bent are in: along its face, up, and out of it */
export const UNROLLED = 'unrolled'

/** Positions and triangles under construction; triangles are counter-clockwise seen from outside. */
interface Solid {
  positions: number[]
  indices: number[]
  /** v50: a bent solid's points as they were before it was bent, for its texture (solidDraw) */
  unrolled?: number[]
}

function toGeometry({ positions, indices, unrolled }: Solid): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  if (unrolled) geometry.setAttribute(UNROLLED, new BufferAttribute(new Float32Array(unrolled), 3))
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

/** An outline in the x/y plane, extruded along z from z0 to z1 (z0 < z1). */
const extrudeAlongZ = (outline: readonly Vector2[], z0: number, z1: number): Solid =>
  loft(outline, (p) => new Vector3(p.x, p.y, z0), (p) => new Vector3(p.x, p.y, z1))

/**
 * An outline in the x/y plane taken to two caps, each flat and the one `far` gives further along z. Both share the side's
 * vertices.
 */
function loft(outline: readonly Vector2[], near: (p: Vector2) => Vector3, far: (p: Vector2) => Vector3): Solid {
  // Counter-clockwise seen from +z, so the side faces below point outward.
  const points = twiceArea(outline) < 0 ? [...outline].reverse() : [...outline]
  const triangles = ShapeUtils.triangulateShape(points.map((p) => p.clone()), []).map(([a, b, c]): [number, number, number] => {
    const ccw = (points[b].x - points[a].x) * (points[c].y - points[a].y) - (points[b].y - points[a].y) * (points[c].x - points[a].x) > 0
    return ccw ? [a, b, c] : [a, c, b]
  })
  return between({ points, triangles, loops: [points.map((_, i) => i)] }, near, far)
}

/** Two caps of the same triangles and the sides between them: the far cap faces +z as listed, the near one is turned round. */
function between<P>({ points, triangles, loops }: StripsOf<P>, near: (p: P) => Vector3, far: (p: P) => Vector3): Solid {
  const n = points.length
  const positions: number[] = []
  for (const cap of [near, far]) for (const p of points) positions.push(...cap(p).toArray())
  const indices: number[] = []
  for (const [a, b, c] of triangles) indices.push(n + a, n + b, n + c, a, c, b)
  for (const loop of loops) {
    loop.forEach((i, k) => {
      const j = loop[(k + 1) % loop.length]
      indices.push(i, j, n + j, i, n + j, n + i)
    })
  }
  return { positions, indices }
}

/** v50: an outline wrapped along a curved face (SPEC v50 rule 16), from `near` to `far` out of it. */
function wrapped(outline: readonly Vector2[], bend: number, near: number, far: number): Solid {
  const radius = wrapRadius(bend, widthOf(outline))
  // Towards the arc's centre all of it comes nearer together.
  const narrow = Math.min(1, ...[near, far].map((d) => (bent(0, d, radius).z + radius) / radius))
  const strips = welded(outlineInStrips(outline, bendStep(radius)), (a, b) => Math.hypot((a.x - b.x) * narrow, a.y - b.y))
  const at = (d: number) => (p: Vector2) => {
    const { x, z } = bent(p.x, d, radius)
    return new Vector3(x, p.y, z)
  }
  const unrolled = [near, far].flatMap((d) => strips.points.flatMap((p) => [p.x, p.y, d]))
  return { ...between(strips, at(near), at(far)), unrolled }
}

/** v50: the sheet a prism on a cone roof is wrapped by, in its own outline's x and y (SPEC v50 rule 17); null for any other. */
export const coneSheet = ({ tip, slope, size }: Pick<ShapeSolid, 'tip' | 'slope' | 'size'>): Sheet | null => (tip === undefined || !slope ? null : sheetOf(tip, size, slope.up))

/** v57: a place of a prism's outline, `x` along its face and `y` up from its lowest, where the face it is wrapped on has it. */
export function onFace(shape: FreeShape, x: number, y: number): Vector3 {
  const sheet = coneSheet(solidOf(shape))
  if (sheet) {
    const at = conePoint(sheet, rolled(sheet, { x, z: y }), 0)
    return new Vector3(at.x, at.y, at.z)
  }
  if (shape.bend === undefined) return new Vector3(x, y, 0)
  const at = bent(x, 0, wrapRadius(shape.bend, shape.size.x))
  return new Vector3(at.x, y, at.z)
}

/** v50: an outline wrapped round a cone and run plumb, its two ends as prismCaps has them on a slope. */
function onConeRoof(outline: readonly Vector2[], sheet: Sheet, { mode, size, slope }: ShapeSolid, overshoot: number): Solid {
  const strips = coneStrips(sheet, outline.map(({ x, y }) => ({ x, z: y })))
  const nearest = Math.min(...strips.points.map(({ far }) => far))
  const below = (p: OnCone) => (slope!.level ? (p.far - nearest) * sheet.sin : 0)
  const at = (rise: (p: OnCone) => number) => (p: OnCone) => {
    const { x, y, z } = conePoint(sheet, p, rise(p))
    return new Vector3(x, y, z)
  }
  if (mode === 'solid') return between(strips, at(() => -BENT_ROOT), at((p) => size.z + below(p)))
  return between(strips, at((p) => -Math.max(LEAST_DEPTH, size.z - below(p))), at(() => overshoot))
}

const widthOf = (outline: readonly Vector2[]): number => Math.max(...outline.map((p) => p.x)) - Math.min(...outline.map((p) => p.x))

/** A bent prism's two ends, out of its face. */
const bentEnds = ({ mode, size }: Pick<ShapeSolid, 'mode' | 'size'>, overshoot: number): [number, number] => (mode === 'solid' ? [-BENT_ROOT, size.z] : [-size.z, overshoot])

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

/** What a shape's solid is made from: a move or a turn leaves it as it is. */
export interface ShapeSolid extends Pick<FreeShape, 'kind' | 'mode' | 'size' | 'outline'> {
  /** v50: a prism on a slope that is not simply pushed along its own z */
  slope: SlopeSolid | null
  /** v50: the radius it is wrapped by (FreeShape.bend) */
  bend?: number
  /** v50: how far the tip of the cone it is wrapped round is (FreeShape.tip) */
  tip?: number
}

/** Everything a shape's solid is built from, and nothing else: as JSON it is the key the solid is kept by. */
export const solidOf = (shape: FreeShape): ShapeSolid => {
  const { kind, mode, size, outline, bend, tip } = shape
  return { kind, mode, size, outline, slope: slopeSolid(shape), ...(bend === undefined ? {} : { bend }), ...(tip === undefined ? {} : { tip }) }
}

/** the least a cut that ends level has under any of its corners, metres */
const LEAST_DEPTH = 0.01

/** The two caps of a prism, from its outline's points: the one deeper in or lower first. */
function prismCaps({ mode, size, slope }: Pick<ShapeSolid, 'mode' | 'size' | 'slope'>, outline: readonly Vector2[], overshoot: number): [(p: Vector2) => Vector3, (p: Vector2) => Vector3] {
  const way = slope?.upright ? new Vector3(slope.up.x, slope.up.y, slope.up.z) : new Vector3(0, 0, 1)
  const rises = (p: Vector2) => (slope ? slope.up.x * p.x + slope.up.y * p.y : 0)
  const highest = slope?.level ? Math.max(...outline.map(rises)) : 0
  // How much higher the highest corner is than this one, along the way the prism runs.
  const below = (p: Vector2) => (slope?.level ? (highest - rises(p)) / (slope.upright ? 1 : slope.up.z) : 0)
  const at = (p: Vector2, far: number) => new Vector3(p.x, p.y, 0).addScaledVector(way, far)
  // A solid stands out of its face (+z); a cut goes in (-z) and starts a little out of the face.
  if (mode === 'solid') return [(p) => at(p, 0), (p) => at(p, size.z + below(p))]
  return [(p) => at(p, -Math.max(LEAST_DEPTH, size.z - below(p))), (p) => at(p, overshoot)]
}

/** The shape's solid in its own frame: indexed, closed, watertight, positions only. A prism's cut starts `overshoot` out of its face. */
export function shapeLocalGeometry(given: ShapeSolid | FreeShape, overshoot = CUT_PRISM_OVERSHOOT): BufferGeometry {
  const shape = 'slope' in given ? given : solidOf(given)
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
      const outline = prismOutline(shape.outline ?? [])
      if (shape.bend !== undefined) return toGeometry(wrapped(outline, shape.bend, ...bentEnds(shape, overshoot)))
      const sheet = coneSheet(shape)
      if (sheet) return toGeometry(onConeRoof(outline, sheet, shape, overshoot))
      return toGeometry(loft(outline, ...prismCaps(shape, outline, overshoot)))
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
  // v12: a box in the wall sits in the middle of its body, which may lie off the line towards the left normal.
  const middle = wall.offset ?? 0
  if (shape.kind !== 'prism') return { at: { x: centre.x + tangent.z * middle, z: centre.z - tangent.x * middle }, yaw }
  // A prism stands on the face of its side, local +z out of it; on the left that is the wall turned round.
  const out = side === 'right' ? { x: -tangent.z, z: tangent.x } : { x: tangent.z, z: -tangent.x }
  const face = wallSides(wall)[side]
  return { at: { x: centre.x + out.x * face, z: centre.z + out.z * face }, yaw: side === 'right' ? yaw : yaw + Math.PI }
}

/** rotateY(yaw) · rotateX(pitch) · rotateZ(roll): how a shape's own frame is turned about its bottom centre. */
export function turnMatrix(yaw: number, { pitch, roll }: Pick<ShapeTurn, 'pitch' | 'roll'>): Matrix4 {
  return new Matrix4()
    .makeRotationY(yaw)
    .multiply(new Matrix4().makeRotationX(pitch))
    .multiply(new Matrix4().makeRotationZ(roll))
}

/** Where the shape stands on the plan and which way it faces: its wall's point and direction while attached, else its own. */
export function shapePlace(doc: HouseDoc, shape: FreeShape): { at: Vec2; yaw: number } {
  return onWall(doc, shape) ?? { at: shape.at, yaw: shape.rotation.yaw }
}

/**
 * The shape's pose: translate(at, levelBase + lift) · rotateY(yaw) · rotateX(pitch) · rotateZ(roll), so tilting
 * turns about the bottom centre. An attached shape takes `at` and the yaw from its wall; a shape whose wall is
 * gone stands where it is stored.
 */
export function shapePose(doc: HouseDoc, shape: FreeShape): Matrix4 {
  const { at, yaw } = shapePlace(doc, shape)
  return new Matrix4().makeTranslation(at.x, levelBase(doc, shape.levelId) + shape.lift, at.z).multiply(turnMatrix(yaw, shape.rotation))
}

/**
 * The pose from the shape's own fields alone, its floor at `base`: a group's ghost and footprint read it, as they
 * have the shape without the house around it (an attached shape stands at its stored point and yaw).
 */
export function freeShapePose(shape: FreeShape, base: number): Matrix4 {
  return new Matrix4().makeTranslation(shape.at.x, base + shape.lift, shape.at.z).multiply(turnMatrix(shape.rotation.yaw, shape.rotation))
}

/** The box around the shape's solid in its own frame, worked out from its sizes (no geometry is built). */
export function shapeLocalBounds(shape: FreeShape): Box3 {
  const { x, y, z } = shape.size
  const outline = shape.kind === 'prism' ? prismOutline(shape.outline ?? []) : []
  if (outline.length === 0) return new Box3(new Vector3(-x / 2, 0, -z / 2), new Vector3(x / 2, y, z / 2))
  if (shape.bend !== undefined) return new Box3().setFromArray(wrapped(outline, shape.bend, ...bentEnds(shape, CUT_PRISM_OVERSHOOT)).positions)
  const solid = solidOf(shape)
  const sheet = coneSheet(solid)
  if (sheet) return new Box3().setFromArray(onConeRoof(outline, sheet, solid, CUT_PRISM_OVERSHOOT).positions)
  const caps = prismCaps(solid, outline, CUT_PRISM_OVERSHOOT)
  return new Box3().setFromPoints(caps.flatMap((cap) => outline.map(cap)))
}

/** The eight corners of a box. */
function corners({ min, max }: Box3): Vector3[] {
  return [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z))
}

/** The corners of the box around the shape, where it stands in the house. */
export function shapeCorners(doc: HouseDoc, shape: FreeShape): Vector3[] {
  const pose = shapePose(doc, shape)
  return corners(shapeLocalBounds(shape)).map((corner) => corner.applyMatrix4(pose))
}

/** The same corners on the plan, from the shape's own fields: what a group's footprint and turning centre take in. */
export function shapePlanCorners(shape: FreeShape): Vec2[] {
  const pose = freeShapePose(shape, 0)
  return corners(shapeLocalBounds(shape)).map((corner) => {
    const { x, z } = corner.applyMatrix4(pose)
    return { x, z }
  })
}

/** The shape's solid where it stands in the house. */
export function shapeWorldGeometry(doc: HouseDoc, shape: FreeShape): BufferGeometry {
  return shapeLocalGeometry(shape).applyMatrix4(shapePose(doc, shape))
}
