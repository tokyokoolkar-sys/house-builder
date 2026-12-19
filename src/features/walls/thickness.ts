// The rules that set a wall's thickness and where its body sits (SPEC v12 rules 9–11). Pure, except
// setWallThickness, which makes the one commit.
import { WALL_THICKNESS } from '../../core/constants'
import { pointInPolygon } from '../../core/geometry'
import { wallRisesInto } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, Side, Vec2, Wall } from '../../core/types'
import { WALL_THICKNESS_MAX, WALL_THICKNESS_MIN, wallSides, wallThickness } from '../../core/wallFaces'
import type { DrawOn } from './wallSettings'
import { roomsFor } from './useRooms'
import { wallLeftNormalAt, wallLength, wallPointAt } from './wallMath'

/** The thicknesses the card offers as buttons, metres. */
export const THICKNESS_PICKS = [0.1, 0.15, 0.2, 0.3] as const

/** How far off a face the probe that finds the rooms stands, metres. */
const PROBE = 0.05

/** The two fields a wall may carry for its thickness and body; an absent field means the default. */
export type WallFields = Pick<Wall, 'thickness' | 'offset'>

/** Rounds to the millimetre, and never gives -0. */
const mm = (metres: number): number => Math.round(metres * 1000) / 1000 + 0

const within = (value: number, limit: number): number => Math.min(limit, Math.max(-limit, value))

export const opposite = (side: Side): Side => (side === 'left' ? 'right' : 'left')

/**
 * The side of the wall with no room, found from the room outlines of its level: exactly one side must have a
 * room just beyond its face. Null when both sides have one (a partition) or neither does (a lone wall).
 * v24 (SPEC H9): a wall with no room on either side on its own level (a hanging wall bounds none there) is read on the
 * first level it rises into where it has a room beside it.
 */
export function outsideSide(doc: HouseDoc, wall: Wall): Side | null {
  const length = wallLength(wall)
  if (length === 0) return null
  const middle = wallPointAt(wall, length / 2)
  const normal = wallLeftNormalAt(wall, length / 2)
  const sides = wallSides(wall)
  // A point just past a face, on that side of the line.
  const beyond = (side: Side): Vec2 => {
    const direction = side === 'left' ? 1 : -1
    const reach = sides[side] + PROBE
    return { x: middle.x + normal.x * direction * reach, z: middle.z + normal.z * direction * reach }
  }
  const levels = [wall.levelId, ...doc.levels.map(({ id }) => id).filter((id) => wallRisesInto(doc, wall, id))]
  for (const levelId of levels) {
    const rooms = roomsFor(doc, levelId).map((room) => room.polygon)
    const inRoom = (p: Vec2) => rooms.some((polygon) => pointInPolygon(p, polygon))
    const left = inRoom(beyond('left'))
    const right = inRoom(beyond('right'))
    if (left && right) return null
    if (left !== right) return left ? 'right' : 'left'
  }
  return null
}

const skinSides = new WeakMap<HouseDoc, Map<Id, Side>>()

/**
 * v42 (SPEC v42 P1): the side whose finish a wall's unpainted ends and top wear: its outside, else (a lone wall, a
 * partition) side A. Worked out once per doc and wall, as every commit makes a new doc.
 */
export function skinSide(doc: HouseDoc, wall: Wall): Side {
  let known = skinSides.get(doc)
  if (!known) skinSides.set(doc, (known = new Map()))
  let side = known.get(wall.id)
  if (side === undefined) known.set(wall.id, (side = outsideSide(doc, wall) ?? 'left'))
  return side
}

/**
 * The thickness and body a wall takes when set to `requested` (SPEC v12 rule 10). Clamped to the range and
 * rounded to the millimetre. With a room on one side only, the face on the side with no room keeps its place
 * and the wall grows or shrinks inwards. Otherwise the body keeps its offset. A field left out is the default
 * (WALL_THICKNESS, centred), so a wall set back to that saves as it did before v12.
 */
export function withThickness(doc: HouseDoc, wall: Wall, requested: number): WallFields {
  const thickness = mm(Math.min(WALL_THICKNESS_MAX, Math.max(WALL_THICKNESS_MIN, requested)))
  const half = thickness / 2
  const outside = outsideSide(doc, wall)
  // Left face = half + offset, right face = half - offset: solve for the offset that keeps the outside face.
  const offset = outside
    ? mm(within(outside === 'left' ? wallSides(wall).left - half : half - wallSides(wall).right, half))
    : mm(within(wall.offset ?? 0, half))
  return {
    thickness: thickness === WALL_THICKNESS ? undefined : thickness,
    offset: offset === 0 ? undefined : offset,
  }
}

/** The body's offset for a wall drawn on the chosen side of its line: none, or half its thickness to the left or right. */
export function drawOffset(on: DrawOn, thickness: number): number {
  if (on === 'centre') return 0
  return on === 'left' ? mm(thickness / 2) : -mm(thickness / 2)
}

/** The fields a wall drawn by the wall tool takes: only what differs from a 15 cm wall centred on its line. */
export function drawnFields({ thickness, drawOn }: { thickness: number; drawOn: DrawOn }): WallFields {
  const fields: WallFields = {}
  if (thickness !== WALL_THICKNESS) fields.thickness = thickness
  const offset = drawOffset(drawOn, thickness)
  if (offset !== 0) fields.offset = offset
  return fields
}

/** Sets the wall's thickness in one commit, keeping its outside face where it is. Nothing when nothing changes. */
export function setWallThickness(id: Id, thickness: number): boolean {
  const { doc, commit } = useHouse.getState()
  const wall = doc.walls[id]
  if (!wall) return false
  const next = withThickness(doc, wall, thickness)
  const same =
    wallThickness({ thickness: next.thickness }) === wallThickness(wall) && (next.offset ?? 0) === (wall.offset ?? 0)
  if (same) return false
  commit('Wall thickness', (draft) => {
    const target = draft.walls[id]
    delete target.thickness
    delete target.offset
    // Only the fields that are set: an absent field is the default, and saves as no key at all.
    if (next.thickness !== undefined) target.thickness = next.thickness
    if (next.offset !== undefined) target.offset = next.offset
  })
  return true
}
