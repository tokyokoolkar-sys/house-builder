// The build-mode size arrows of a selected shape (SPEC v10 Q11): which arrows it has, where each stands, which
// size it drags, and the shape a pull asks for. Pure.
import { Vector3 } from 'three'
import { SHAPE_SIZE_MAX, SHAPE_SIZE_MIN } from '../../core/constants'
import { onLot } from '../../core/lot'
import { OFF_LOT, tidy } from '../../core/pullEdge'
import type { FreeShape, HouseDoc } from '../../core/types'
import { METRE_STEPS, type Point3, type ValueRule } from '../../scene/arrowMath'
import { shapePose, turnMatrix } from './geometry'
import { liftMax } from './shapeRules'

/** A side of the footprint (along the shape's own x or z, the + or - way out), the top, or a round shape's radius. */
export type ShapeArrowName = 'side:x+' | 'side:x-' | 'side:z+' | 'side:z-' | 'top' | 'radius'

/** Every size an arrow drags: 0.05 m steps (0.01 m with Shift), 0.05..24 m. */
export const SIZE_RULE: ValueRule = { min: SHAPE_SIZE_MIN, max: SHAPE_SIZE_MAX, ...METRE_STEPS }

const SIDES: readonly ShapeArrowName[] = ['side:x+', 'side:x-', 'side:z+', 'side:z-']

export interface ShapeArrow {
  name: ShapeArrowName
  /** the tail, in world metres */
  at: Point3
  /** the way the size grows */
  direction: Point3
}

/**
 * Which arrows a shape has. A prism has only the push arrow, which is the knife's (SPEC v10 Q16). An attached
 * shape's sides belong to its wall (moving along it is builder 3's), so it has no side arrows.
 */
export function arrowNames(shape: FreeShape): ShapeArrowName[] {
  switch (shape.kind) {
    case 'prism':
      return []
    case 'sphere':
      return ['radius']
    case 'cylinder':
    case 'cone':
      return ['radius', 'top']
    default:
      return shape.attach ? ['top'] : [...SIDES, 'top']
  }
}

/** Where an arrow stands in the shape's own frame: a side's middle at half height, the top, or the +x side for a radius. */
function localArrow(shape: FreeShape, name: ShapeArrowName): { at: Vector3; direction: Vector3 } {
  const { x, y, z } = shape.size
  switch (name) {
    case 'side:x+':
      return { at: new Vector3(x / 2, y / 2, 0), direction: new Vector3(1, 0, 0) }
    case 'side:x-':
      return { at: new Vector3(-x / 2, y / 2, 0), direction: new Vector3(-1, 0, 0) }
    case 'side:z+':
      return { at: new Vector3(0, y / 2, z / 2), direction: new Vector3(0, 0, 1) }
    case 'side:z-':
      return { at: new Vector3(0, y / 2, -z / 2), direction: new Vector3(0, 0, -1) }
    case 'top':
      // A wedge is full height only along its back (-z), so its top arrow stands there.
      return { at: new Vector3(0, y, shape.kind === 'wedge' ? -z / 2 : 0), direction: new Vector3(0, 1, 0) }
    case 'radius':
      return { at: new Vector3(x / 2, y / 2, 0), direction: new Vector3(1, 0, 0) }
  }
}

/** The shape's arrows where it stands: in its turned frame, so a tipped shape's arrows stand on its tipped sides. */
export function shapeArrows(doc: HouseDoc, shape: FreeShape): ShapeArrow[] {
  const pose = shapePose(doc, shape)
  return arrowNames(shape).map((name) => {
    const { at, direction } = localArrow(shape, name)
    at.applyMatrix4(pose)
    direction.transformDirection(pose)
    return { name, at: { x: at.x, y: at.y, z: at.z }, direction: { x: direction.x, y: direction.y, z: direction.z } }
  })
}

/** The size an arrow drags: the width or depth across the side it stands on, the height, or the diameter. */
export function arrowValue(shape: FreeShape, name: ShapeArrowName): number {
  if (name === 'top') return shape.size.y
  return name === 'side:z+' || name === 'side:z-' ? shape.size.z : shape.size.x
}

/** A radius arrow moves its own side and the one across: the diameter grows by twice the pull. */
export const radiusAlong = (along: number, start: number): number => start + 2 * along

/**
 * The shape with the arrow's size set to `size` (snapped and in range already), or the placing rules' message when
 * its centre would leave the lot. A side moves alone, the one across staying where it is: the bottom centre moves
 * half the change toward the pulled side, along the shape's own axis. On a tipped shape that axis rises or falls;
 * the rise goes into the lift, which stays within 0..the top of the house. The top keeps the bottom where it is;
 * a radius keeps the centre (a sphere grows up from its bottom, all three sizes together).
 */
export function resizedShape(doc: HouseDoc, shape: FreeShape, name: ShapeArrowName, size: number): FreeShape | string {
  if (name === 'top') return { ...shape, size: { ...shape.size, y: size } }
  if (name === 'radius') {
    return { ...shape, size: shape.kind === 'sphere' ? { x: size, y: size, z: size } : { ...shape.size, x: size, z: size } }
  }
  const axis = name === 'side:x+' || name === 'side:x-' ? 'x' : 'z'
  const half = ((name.endsWith('+') ? 1 : -1) * (size - shape.size[axis])) / 2
  const shift = new Vector3(axis === 'x' ? half : 0, 0, axis === 'z' ? half : 0).applyMatrix4(turnMatrix(shape.rotation.yaw, shape.rotation))
  const at = { x: tidy(shape.at.x + shift.x), z: tidy(shape.at.z + shift.z) }
  if (!onLot(doc, at)) return OFF_LOT
  const lift = Math.min(liftMax(doc, shape), Math.max(0, tidy(shape.lift + shift.y)))
  return { ...shape, at, lift, size: { ...shape.size, [axis]: size } }
}
