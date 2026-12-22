// The shape rules that need no three.js: what a click places, and the card's one-commit edits.
import { SHAPE_SIZE_MAX, SHAPE_SIZE_MIN } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { currentLevel, levelBase, stackTop } from '../../core/levels'
import { onLot } from '../../core/lot'
import { roofTop } from '../../core/parapets'
import { isFlat } from './flat'
import { cutIntoOf, NOTHING_UNDER, pushed, withPush } from './push'
import { OFF_LOT } from '../../core/pullEdge'
import { useHouse } from '../../core/store'
import type { FreeShape, FreeShapeKind, HouseDoc, Id, ShapeMode, ShapeSize, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { settleJoins } from './join/joins'

/** A new shape's every size, in metres (a sphere's diameter). */
export const NEW_SHAPE_SIZE = 1

/** Kinds the card sizes by one diameter: round seen from above. */
export const ROUND_KINDS: readonly FreeShapeKind[] = ['cylinder', 'cone', 'sphere']

export function newShape(id: Id, levelId: Id, kind: FreeShapeKind, mode: ShapeMode, at: Vec2): FreeShape {
  return {
    id,
    levelId,
    kind,
    mode,
    at,
    lift: 0,
    size: { x: NEW_SHAPE_SIZE, y: NEW_SHAPE_SIZE, z: NEW_SHAPE_SIZE },
    rotation: { yaw: 0, pitch: 0, roll: 0 },
    finish: DEFAULT_FINISH.wall(),
  }
}

/**
 * A click of the shape tool: a 1 m shape centred on `at` (the spot the tool has already snapped, to an object or the
 * point grid, SPEC v11 rule 1) on the current level, then selected. Refused off the lot, with the placing rules'
 * toast. False when nothing was placed.
 */
export function placeShape(at: Vec2, kind: FreeShapeKind, mode: ShapeMode): boolean {
  if (!onLot(useHouse.getState().doc, at)) {
    useUI.getState().toast(OFF_LOT)
    return false
  }
  const id = crypto.randomUUID()
  const levelId = currentLevel().id
  useHouse.getState().commit('Add shape', (draft) => {
    draft.shapes[id] = newShape(id, levelId, kind, mode, at)
  })
  useUI.getState().setSelection({ kind: 'shape', id })
  return true
}

export const clampShapeSize = (metres: number) => Math.min(SHAPE_SIZE_MAX, Math.max(SHAPE_SIZE_MIN, metres))

/**
 * How far a shape can be lifted from its own level's floor: up to the top of the highest level, v50: or of a flat roof over
 * it, and down to the level's floor, or its deepest sunken floor (a shape let go of by either stays where it stands).
 */
export function liftRange(doc: HouseDoc, { levelId }: Pick<FreeShape, 'levelId'>): { min: number; max: number } {
  const tops = Object.values(doc.roofs).flatMap((roof) => (roof.style === 'flat' ? [roofTop(doc, roof)] : []))
  const sunken = Object.values(doc.floors).flatMap((floor) => (floor.levelId === levelId && floor.height < 0 ? [floor.height] : []))
  return { min: Math.min(0, ...sunken), max: Math.max(0, Math.max(stackTop(doc), ...tops) - levelBase(doc, levelId)) }
}

/** The shape's lift, held to its range. */
export function heldLift(doc: HouseDoc, shape: Pick<FreeShape, 'levelId' | 'lift'>): number {
  const { min, max } = liftRange(doc, shape)
  return Math.min(max, Math.max(min, shape.lift))
}

/** One "Edit shape" commit, or none when `change` leaves the shape as it was. */
function editShape(id: Id, change: (shape: FreeShape) => FreeShape): boolean {
  const house = useHouse.getState()
  const current = house.doc.shapes[id]
  if (!current) return false
  const next = change(current)
  if (JSON.stringify(next) === JSON.stringify(current)) return false
  house.commit('Edit shape', (draft) => {
    draft.shapes[id] = next
  })
  return true
}

/**
 * Solid or cut, one commit. A cut takes no part in a join: its join goes, and a join left with one solid member goes
 * too, in the same commit (SPEC v16 rule 17).
 */
export function setShapeMode(id: Id, mode: ShapeMode): boolean {
  const house = useHouse.getState()
  const current = house.doc.shapes[id]
  if (!current) return false
  let next: FreeShape = { ...current, mode }
  // v50: one lying on a floor or a roof cuts no deeper than there is something under it, as its arrow does.
  if (isFlat(current)) {
    const result = pushed(mode === 'cut' ? -current.size.z : current.size.z, cutIntoOf(house.doc, current))
    if (!result) {
      useUI.getState().toast(NOTHING_UNDER)
      return false
    }
    next = withPush(current, result)
  }
  if (mode === 'cut') delete next.join
  if (JSON.stringify(next) === JSON.stringify(current)) return false
  house.commit('Edit shape', (draft) => {
    draft.shapes[id] = next
    settleJoins(draft)
  })
  return true
}

/** Each given size, held to the limits. */
export const setShapeSize = (id: Id, patch: Partial<ShapeSize>) =>
  editShape(id, (shape) => {
    const size = { ...shape.size }
    for (const axis of ['x', 'y', 'z'] as const) if (patch[axis] !== undefined) size[axis] = clampShapeSize(patch[axis])
    const result = patch.z !== undefined && shape.mode === 'cut' && isFlat(shape) ? pushed(-size.z, cutIntoOf(useHouse.getState().doc, shape)) : null
    return result ? withPush({ ...shape, size }, result) : { ...shape, size }
  })

/** A round shape's diameter is its width and depth; a sphere's is its height too. */
export const setShapeDiameter = (id: Id, diameter: number) =>
  setShapeSize(id, useHouse.getState().doc.shapes[id]?.kind === 'sphere' ? { x: diameter, y: diameter, z: diameter } : { x: diameter, z: diameter })

export const setShapeLift = (id: Id, lift: number) =>
  editShape(id, (shape) => ({ ...shape, lift: heldLift(useHouse.getState().doc, { ...shape, lift }) }))
