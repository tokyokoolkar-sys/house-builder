// A prism lying on a floor or a roof (SPEC v50 rules 6, 11, 12): the knife's outline on its top. Its own z is out of it,
// its outline's x runs along `along` and the outline's z along `up`. On a level top those two lie on the plan; on a slope,
// before its own turn (its roll), `along` is level, along the eave, and `up` climbs. Pure: read off the shape's own fields.
import type { FreeShape, ShapeLean, ShapeTurn, Vec2 } from '../../core/types'
import type { Point3 } from '../../scene/arrowMath'
import { conePoint, rolled, roundOnce, sheetPath, type Sheet } from './cone'

/** the pitch that lays a prism's face up; on a slope it is the slope's angle more */
export const FLAT_PITCH = -Math.PI / 2
const SAME = 1e-9

/** Whether the shape is a prism lying level on no wall, its outline seen from above. */
export const isFlat = ({ kind, attach, rotation, bend }: Pick<FreeShape, 'kind' | 'attach' | 'rotation' | 'bend'>): boolean =>
  kind === 'prism' && !attach && bend === undefined && Math.abs(rotation.pitch - FLAT_PITCH) < SAME && Math.abs(rotation.roll) < SAME

/** Whether it lies on a roof's slope. */
export const isSloped = (shape: Pick<FreeShape, 'kind' | 'attach' | 'rotation' | 'host' | 'bend'>): boolean => shape.kind === 'prism' && shape.host?.kind === 'roof' && !isFlat(shape)

/** Whether it lies on a floor or a roof, or on nothing but level. */
export const isLaid = (shape: Pick<FreeShape, 'kind' | 'attach' | 'rotation' | 'host' | 'bend'>): boolean => isFlat(shape) || isSloped(shape)

/** A turned shape's own x, y and z in the house: rotateY(yaw) · rotateX(pitch) · rotateZ(roll), as shapePose turns it. */
export function axesOf({ yaw, pitch, roll }: ShapeTurn): { along: Point3; up: Point3; out: Point3 } {
  const [cy, sy, cr, sr] = [Math.cos(yaw), Math.sin(yaw), Math.cos(roll), Math.sin(roll)]
  // Level exactly, not to within the cosine's last digit.
  const [cp, sp] = pitch === FLAT_PITCH ? [0, -1] : [Math.cos(pitch), Math.sin(pitch)]
  const turned = (x: number, y: number, z: number): Point3 => ({ x: cy * x + sy * z, y, z: cy * z - sy * x })
  return { along: turned(cr, cp * sr, sp * sr), up: turned(-sr, cp * cr, sp * cr), out: turned(0, -sp, cp) }
}

/** The yaw whose outline x runs along this unit direction on the plan. */
export const yawAlong = (along: Vec2): number => Math.atan2(-along.z, along.x) + 0

/** The sheet a prism on a cone roof is wrapped by, in its own outline's x and y; `up` is the way up in the same frame. */
export function sheetOf(tip: number, { y }: Pick<FreeShape['size'], 'y'>, up: Point3): Sheet {
  const sin = Math.hypot(up.x, up.y)
  const way = { x: up.x / sin, z: up.y / sin }
  // It touches the cone along the line through the outline's middle.
  return { tip: { x: way.x * tip, z: y / 2 + way.z * tip }, up: way, cos: up.z, sin }
}

type Laid = Pick<FreeShape, 'at' | 'lift' | 'rotation' | 'outline' | 'size' | 'tip'>

/** A prism's outline on a cone roof, in its own x and y, with the points its curve asks for; null for one on no cone. */
function sheetOutline({ tip, size, rotation, outline = [] }: Laid): { sheet: Sheet; path: Vec2[] } | null {
  const { along, up, out } = axesOf(rotation)
  if (tip === undefined || out.y < STEEPEST || out.y > 1 - SAME) return null
  const lowest = Math.min(...outline.map((p) => p.z))
  const sheet = sheetOf(tip, size, { x: along.y, y: up.y, z: out.y })
  return { sheet, path: sheetPath(sheet, outline.map(({ x, z }) => ({ x, z: z - lowest })), true) }
}

/** Whether a prism on a cone roof goes round it less than once; true for any other. */
export function goesRoundOnce(shape: Laid): boolean {
  const on = sheetOutline(shape)
  return !on || roundOnce(on.sheet, on.path)
}

/** A laid prism's outline where it lies, heights over its level's floor, in its own order; on a cone roof with more points between. */
export function laidOutline(shape: Laid): Point3[] {
  const { at, lift, rotation, outline = [] } = shape
  const { along, up, out } = axesOf(rotation)
  // `at` is the middle of the outline's lowest line, as a prism's place on a wall is (geometry.ts prismOutline).
  const lowest = Math.min(...outline.map((p) => p.z))
  const on = sheetOutline(shape)
  const own = on ? on.path.map((p) => conePoint(on.sheet, rolled(on.sheet, p))) : outline.map(({ x, z }) => ({ x, y: z - lowest, z: 0 }))
  return own.map(({ x, y, z }) => ({ x: at.x + along.x * x + up.x * y + out.x * z, y: lift + along.y * x + up.y * y + out.y * z, z: at.z + along.z * x + up.z * y + out.z * z }))
}

/** A laid prism's outline on the plan. */
export const planOutline = (shape: Parameters<typeof laidOutline>[0]): Vec2[] => laidOutline(shape).map(({ x, z }) => ({ x, z }))

/** A laid prism's middle, its outline's extent's: on the plan, and over its level's floor. */
export function laidMiddle({ at, lift, rotation, size }: Pick<FreeShape, 'at' | 'lift' | 'rotation' | 'size'>): Point3 {
  const { up } = axesOf(rotation)
  return { x: at.x + (up.x * size.y) / 2, y: lift + (up.y * size.y) / 2, z: at.z + (up.z * size.y) / 2 }
}

/** The place that puts a laid prism's middle at `middle`. */
export function placeAbout({ rotation, size }: Pick<FreeShape, 'rotation' | 'size'>, middle: Point3): Pick<FreeShape, 'at' | 'lift'> {
  const { up } = axesOf(rotation)
  return { at: { x: middle.x - (up.x * size.y) / 2, z: middle.z - (up.z * size.y) / 2 }, lift: middle.y - (up.y * size.y) / 2 }
}

/**
 * The way a shape on a roof stands when nothing was chosen: a solid upright, a cut square to the slope (SPEC v50 rule 12).
 * On a cone everything is upright: that has no even thickness for a cut to go in square to.
 */
export const usualLean = ({ host, mode, tip }: Pick<FreeShape, 'host' | 'mode' | 'tip'>): ShapeLean => (tip !== undefined || (host?.kind === 'roof' && mode === 'solid') ? 'upright' : 'square')
export const leanOf = (shape: Pick<FreeShape, 'lean' | 'host' | 'mode' | 'tip'>): ShapeLean => shape.lean ?? usualLean(shape)

/** a face nearer than this to upright (the cosine of its slope) has no upright way out of it */
const STEEPEST = 0.05

/** The way up in a slope prism's own frame; null for any other shape, and on a level face, where up is its own z. */
function upIn({ kind, attach, rotation }: Pick<FreeShape, 'kind' | 'attach' | 'rotation'>): Point3 | null {
  if (kind !== 'prism' || attach) return null
  const { along, up, out } = axesOf(rotation)
  return out.y < STEEPEST || out.y > 1 - SAME ? null : { x: along.y, y: up.y, z: out.y }
}

/** How a prism on a slope is not simply its outline pushed along its own z. */
export interface SlopeSolid {
  /** the way up, in its own frame */
  up: Point3
  /** it runs along that, not along its own z */
  upright: boolean
  /** it ends level: an upright solid's top, and the end of a cut that goes on through the ceiling below, or through a cone */
  level: boolean
}

export function slopeSolid(shape: Pick<FreeShape, 'kind' | 'attach' | 'rotation' | 'lean' | 'host' | 'mode' | 'through' | 'tip'>): SlopeSolid | null {
  const upright = leanOf(shape) === 'upright'
  const level = (upright && shape.mode === 'solid') || shape.through === 'ceiling' || (shape.tip !== undefined && shape.through !== undefined)
  const up = upright || level ? upIn(shape) : null
  return up && { up, upright, level }
}

/** The way a laid prism stands out of its face, unit, in the house. */
export const standsAlong = (shape: Parameters<typeof slopeSolid>[0]): Point3 =>
  slopeSolid(shape)?.upright ? { x: 0, y: 1, z: 0 } : axesOf(shape.rotation).out

/** How far an upright solid's highest corner is over its middle: its height is measured from that corner (0 for any other). */
export function riseOf(shape: FreeShape): number {
  const slope = shape.mode === 'solid' ? slopeSolid(shape) : null
  if (!slope?.upright) return 0
  return Math.max(...laidOutline(shape).map(({ y }) => y)) - laidMiddle(shape).y
}
