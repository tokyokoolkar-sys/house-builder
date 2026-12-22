// The shape rules that need no three.js: what a click places, and the card's one-commit edits.
import { SHAPE_SIZE_MAX, SHAPE_SIZE_MIN } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { currentLevel, levelBase, stackTop } from '../../core/levels'
import { onLot } from '../../core/lot'
import { roofTop } from '../../core/parapets'
import { followWall } from './attach'
import { bendReach } from './bend'
import { isLaid, leanOf } from './flat'
import { hasRoom } from './knife/seat'
import { hostTops, topAt } from './knife/surfaces'
import { cutIntoOf, MEETS_NEXT, NOTHING_UNDER, pushed, withPush } from './push'
import { OFF_LOT } from '../../core/pullEdge'
import { useHouse } from '../../core/store'
import type { FreeShape, FreeShapeKind, HouseDoc, Id, ShapeLean, ShapeMode, ShapeSize, Vec2 } from '../../core/types'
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
 * How far a shape can be lifted from its own level's floor: up to the top of the highest level, v50: or of a roof over it,
 * and down to the level's floor, or its deepest sunken floor (a shape let go of by either stays where it stands).
 */
export function liftRange(doc: HouseDoc, { levelId }: Pick<FreeShape, 'levelId'>): { min: number; max: number } {
  const tops = Object.values(doc.roofs).flatMap((roof) =>
    roof.style === 'flat' ? [roofTop(doc, roof)] : hostTops(doc, { kind: 'roof', id: roof.id }).flatMap((top) => (top.cone ? [top.y] : top.rings.flat().map((p) => topAt(top, p)))),
  )
  const sunken = Object.values(doc.floors).flatMap((floor) => (floor.levelId === levelId && floor.height < 0 ? [floor.height] : []))
  return { min: Math.min(0, ...sunken), max: Math.max(0, Math.max(stackTop(doc), ...tops) - levelBase(doc, levelId)) }
}

/** The shape's lift, held to its range. */
export function heldLift(doc: HouseDoc, shape: Pick<FreeShape, 'levelId' | 'lift'>): number {
  // A roof's top is worked out only for a shape over the house's own.
  if (shape.lift >= 0 && shape.lift <= stackTop(doc) - levelBase(doc, shape.levelId)) return shape.lift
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
    // v50: a flat one an older save has on a curved wall is wrapped as it is edited.
    draft.shapes[id] = followWall(house.doc, next)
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
  if (isLaid(current)) {
    const result = pushed(mode === 'cut' ? -current.size.z : current.size.z, cutIntoOf(house.doc, current))
    if (!result) {
      useUI.getState().toast(NOTHING_UNDER)
      return false
    }
    next = withPush(current, result)
    if (!hasRoom(house.doc, next)) {
      useUI.getState().toast(MEETS_NEXT)
      return false
    }
  }
  if (mode === 'cut') delete next.join
  // One let go of with its end at a ceiling is a solid like any other.
  else delete next.through
  if (JSON.stringify(next) === JSON.stringify(current)) return false
  house.commit('Edit shape', (draft) => {
    draft.shapes[id] = followWall(house.doc, next)
    settleJoins(draft)
  })
  return true
}

/** Each given size, held to the limits. */
export const setShapeSize = (id: Id, patch: Partial<ShapeSize>) =>
  editShape(id, (shape) => {
    const size = { ...shape.size }
    for (const axis of ['x', 'y', 'z'] as const) if (patch[axis] !== undefined) size[axis] = clampShapeSize(patch[axis])
    // v50: wrapped on a curve, it goes no nearer the middle of that than the arrow takes it.
    const reach = bendReach(shape.bend)
    size.z = Math.max(SHAPE_SIZE_MIN, Math.min(size.z, shape.mode === 'cut' ? reach.in : reach.out))
    const result = patch.z !== undefined && shape.mode === 'cut' && isLaid(shape) ? pushed(-size.z, cutIntoOf(useHouse.getState().doc, shape)) : null
    return result ? withPush({ ...shape, size }, result) : { ...shape, size }
  })

/** A round shape's diameter is its width and depth; a sphere's is its height too. */
export const setShapeDiameter = (id: Id, diameter: number) =>
  setShapeSize(id, useHouse.getState().doc.shapes[id]?.kind === 'sphere' ? { x: diameter, y: diameter, z: diameter } : { x: diameter, z: diameter })

/** v50: how a shape on a slope stands: square to it or upright (SPEC v50 rule 12). */
export function setShapeLean(id: Id, lean: ShapeLean): boolean {
  const { doc } = useHouse.getState()
  const shape = Object.hasOwn(doc.shapes, id) ? doc.shapes[id] : undefined
  if (!shape || leanOf(shape) === lean) return false
  const next: FreeShape = { ...shape, lean }
  if (!hasRoom(doc, next)) {
    useUI.getState().toast(MEETS_NEXT)
    return false
  }
  return editShape(id, () => next)
}

export const setShapeLift = (id: Id, lift: number) =>
  editShape(id, (shape) => ({ ...shape, lift: heldLift(useHouse.getState().doc, { ...shape, lift }) }))
