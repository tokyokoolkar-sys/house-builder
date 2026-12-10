// A Cut box placed over a wall drops into it (SPEC v10 Q13): along the wall, centred in its thickness and a little
// deeper than it, so that it opens both faces, attached. Solids, and the other kinds, never snap to a wall.
import { WALL_THICKNESS } from '../../core/constants'
import { wallThickness } from '../../core/wallFaces'
import { bottomOf, wallTop } from '../../core/levels'
import { shapeStep } from '../../core/snap'
import { useHouse } from '../../core/store'
import type { FreeShape, HouseDoc, Id } from '../../core/types'
import { useUI } from '../../core/ui'
import { arcLength } from '../walls/arc'
import type { WallHit } from '../walls/wallMath'
import { followWall } from './attach'
import { NEW_SHAPE_SIZE, newShape } from './shapeRules'

/** a wall-snapped box reaches this far past each face of the wall, so the hole it opens keeps no skin */
const FACE_CLEARANCE = 0.01
/** how deep a box dropped into a wall is: right through it (rounded, so that it reads 0.17, not 0.16999999999999998) */
export const throughDepth = (thickness: number = WALL_THICKNESS) => Math.round((thickness + 2 * FACE_CLEARANCE) * 1e9) / 1e9
/** today's wall: 0.17 */
export const THROUGH_DEPTH = throughDepth()

/** The nearest multiple of `step`, rounded to the nanometre so that 0.1 steps stay exact; never -0. */
export const snapTo = (metres: number, step: number): number => Math.round(Math.round(metres / step) * step * 1e9) / 1e9 + 0

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/**
 * The attached cut box a click at `hit` on a wall (`y` from its floor) places: 1 m wide and high, its centre under
 * the pointer along the wall and in height, both snapped to `step` (along from the wall's a end), the box kept
 * within the wall's length and between its bottom (v13: on a platform) and its top. Null when the wall is not in the house.
 */
export function wallSnapBox(doc: HouseDoc, hit: WallHit, id: Id, step: number): FreeShape | null {
  const wall = Object.hasOwn(doc.walls, hit.wallId) ? doc.walls[hit.wallId] : undefined
  if (!wall) return null
  const size = { x: NEW_SHAPE_SIZE, y: NEW_SHAPE_SIZE, z: throughDepth(wallThickness(wall)) }
  const length = arcLength(wall)
  // A wall shorter than the box holds it in its middle.
  const offset = length <= size.x ? length / 2 : clamp(snapTo(hit.along, step), size.x / 2, length - size.x / 2)
  const bottom = bottomOf(wall)
  const lift = clamp(snapTo(hit.y - size.y / 2, step), bottom, Math.max(bottom, wallTop(doc, wall) - size.y))
  return followWall(doc, {
    ...newShape(id, wall.levelId, 'box', 'cut', { x: 0, z: 0 }),
    lift,
    size,
    attach: { wallId: wall.id, offset, side: hit.side },
  })
}

/** A click of the shape tool's Cut box on a wall: the box dropped into it, one "Add shape" commit, then selected. */
export function placeWallBox(hit: WallHit): boolean {
  const id = crypto.randomUUID()
  const box = wallSnapBox(useHouse.getState().doc, hit, id, shapeStep())
  if (!box) return false
  useHouse.getState().commit('Add shape', (draft) => {
    draft.shapes[id] = box
  })
  useUI.getState().setSelection({ kind: 'shape', id })
  return true
}
