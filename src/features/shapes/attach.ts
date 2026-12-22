// Shapes attached to a wall (SPEC v10 Q14). Such a shape stands where its wall says (shapePose takes `at` and the
// yaw from the wall), so a wall edit mostly has to keep its offset right: every edit that moves, splits, joins,
// turns round or mirrors a wall carries its shapes as it carries its doors and windows, and the wall code calls
// these wherever it re-homes openings. `at` and the yaw are written back from the wall each time, so that what is
// stored still says where the shape stands.
import { carrierOf, letGoOfHost } from '../../core/carrier'
import { useHouse } from '../../core/store'
import type { FreeShape, HouseDoc, Id, ShapeAttach, Vec2 } from '../../core/types'
import { arcLength } from '../walls/arc'
import { bendOn } from './bend'
import { shapePose } from './geometry'

/** A shape that hangs on a wall. */
export type Attached = FreeShape & { attach: ShapeAttach }

export const isAttached = (shape: FreeShape): shape is Attached => shape.attach !== undefined

/** The shapes attached to this wall. */
export const shapesOn = (doc: HouseDoc, wallId: Id): Attached[] =>
  Object.values(doc.shapes).filter((shape): shape is Attached => shape.attach?.wallId === wallId)

/** The shape at another place on a wall, every other field kept. */
export const onWallAt = (shape: Attached, wallId: Id, offset: number): Attached => ({
  ...shape,
  attach: { ...shape.attach, wallId, offset },
})

/** Where the shape stands in plan and the way it faces, read off its pose: an attached shape's come from its wall. */
export function standing(doc: HouseDoc, shape: FreeShape): { at: Vec2; yaw: number } {
  // Untilted, the pose turns by the yaw alone, which its first column then gives.
  const flat = { ...shape, rotation: { ...shape.rotation, pitch: 0, roll: 0 } }
  const m = shapePose(doc, flat).elements
  return { at: { x: m[12] + 0, z: m[14] + 0 }, yaw: Math.atan2(-m[2], m[0]) + 0 }
}

/**
 * The shape as its wall in `doc` holds it now: the offset kept within the wall's length, `at` and the yaw written
 * from the wall. A free shape, or one whose wall is gone, is given back as it is.
 */
export function followWall(doc: HouseDoc, shape: FreeShape): FreeShape {
  const wall = shape.attach && doc.walls[shape.attach.wallId]
  if (!shape.attach || !wall) return shape
  const offset = Math.min(arcLength(wall), Math.max(0, shape.attach.offset))
  const held = { ...shape, attach: { ...shape.attach, offset } }
  const { at, yaw } = standing(doc, held)
  return withBend({ ...held, at, rotation: { ...shape.rotation, yaw } }, bendOn(wall, shape.attach.side))
}

/** v50: a prism wrapped by this radius, or flat (SPEC v50 rule 16); any other kind as it is. */
function withBend(shape: FreeShape, bend: number | undefined): FreeShape {
  if (shape.kind !== 'prism' || shape.bend === bend) return shape
  const { bend: _, ...flat } = shape
  void _
  return bend === undefined ? flat : { ...flat, bend }
}

/**
 * v50: the prisms on walls whose curve or thickness the step changed, wrapped as those now are, whatever wrote it. One on
 * a wall left as it was stays as it is: a flat one of an older save among them.
 */
export function settleBends(before: HouseDoc, draft: HouseDoc): void {
  for (const shape of Object.values(draft.shapes)) {
    if (shape.kind !== 'prism' || !shape.attach) continue
    const { wallId, side } = shape.attach
    const [was, wall] = [before.walls[wallId], draft.walls[wallId]]
    if (!wall) continue
    const bend = bendOn(wall, side)
    if (bend === undefined || !was || bend !== bendOn(was, side)) draft.shapes[shape.id] = withBend(shape, bend)
  }
}

/** Writes each of these shapes of `doc` (a working copy) back as its wall now holds it. */
export function followWalls(doc: HouseDoc, ids: Iterable<Id>): void {
  for (const id of ids) {
    const shape = doc.shapes[id]
    if (shape) doc.shapes[id] = followWall(doc, shape)
  }
}

/** The shape standing exactly where it stands, attached to nothing. */
export function freed(doc: HouseDoc, shape: FreeShape): FreeShape {
  const { at, yaw } = standing(doc, shape)
  const free: FreeShape = { ...shape, at, rotation: { ...shape.rotation, yaw } }
  delete free.attach
  return letGoOfHost(free)
}

/**
 * The shape on its wall drawn the other way round, `length` long: the same place, so the offset is measured from
 * the other end and the side is named the other way. A box's yaw follows the wall, so it turns half round; its tilts
 * change sign, which puts it back exactly as it stood (a box is the same turned half round). A prism takes its frame
 * from its face, which the side already names, so nothing else changes.
 */
export function reversedOnWall(shape: Attached, length: number): Attached {
  const side = shape.attach.side === 'left' ? 'right' : 'left'
  const attach: ShapeAttach = { ...shape.attach, offset: length - shape.attach.offset, side }
  if (shape.kind === 'prism') return { ...shape, attach }
  const { pitch, roll } = shape.rotation
  return { ...shape, attach, rotation: { ...shape.rotation, pitch: -pitch + 0, roll: -roll + 0 } }
}

/**
 * The shape on its wall mirrored (SPEC v8 Q14, v10 Q21). The mirrored wall is stored the other way round, so each
 * face keeps its side and the offset is measured from the other end. A mirror turns the roll the other way and flips
 * a prism's outline along the wall; the pitch, about the axis along the wall, stays.
 */
export function mirroredOnWall(shape: Attached, length: number): Attached {
  const mirrored: Attached = {
    ...shape,
    attach: { ...shape.attach, offset: length - shape.attach.offset },
    rotation: { ...shape.rotation, roll: -shape.rotation.roll + 0 },
  }
  if (shape.outline) mirrored.outline = shape.outline.map(({ x, z }) => ({ x: -x + 0, z }))
  return mirrored
}

/** The card's Detach (SPEC v10 Q14): the shape keeps where it stands and stops following its wall, floor or roof. One commit. */
export function detachShape(id: Id): void {
  const house = useHouse.getState()
  const shape = Object.hasOwn(house.doc.shapes, id) ? house.doc.shapes[id] : undefined
  if (!shape || !carrierOf(shape)) return
  const free = freed(house.doc, shape)
  house.commit('Detach shape', (draft) => {
    draft.shapes[id] = free
  })
}
