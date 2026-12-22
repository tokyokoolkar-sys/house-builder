// A Cut box placed over a wall drops into it (SPEC v10 Q13): along the wall, centred in its thickness and a little
// deeper than it, so that it opens both faces, attached. Solids, and the other kinds, never snap to a wall.
import { WALL_THICKNESS } from '../../core/constants'
import { wallThickness } from '../../core/wallFaces'
import { bottomOf, wallTop } from '../../core/levels'
import { shapeStep } from '../../core/snap'
import { useHouse } from '../../core/store'
import type { FreeShape, HouseDoc, Id, ShapeMode, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { arcLength } from '../walls/arc'
import type { WallHit } from '../walls/wallMath'
import { followWall } from './attach'
import { faceScale } from './bend'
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
/**
 * v17 rule 7: the shape tool's presets. A Niche is a cut prism on a wall's face, 0.6 m wide and 0.8 m tall with its sill
 * at 0.9 m, and no deeper than NICHE.depth or the wall's thickness less NICHE.clearance. A Shelf is a solid prism on
 * the face, 0.8 m wide and 0.04 m thick, 0.25 m out, at 1.2 m. Both are attached to the face clicked.
 */
export const NICHE = { width: 0.6, height: 0.8, sill: 0.9, depth: 0.2, clearance: 0.05 } as const
export const SHELF = { width: 0.8, thickness: 0.05, depth: 0.25, height: 1.2 } as const
export type ShapePreset = 'niche' | 'shelf'

/** What a preset makes, whatever the tool's Solid / Cut says: a niche is cut into the wall, a shelf stands out of it. */
export const PRESET_MODES: Record<ShapePreset, ShapeMode> = { niche: 'cut', shelf: 'solid' }

/** A niche's depth into a wall of this thickness (metres): never past the wall's middle, and always some wall left. */
export const nicheDepth = (thickness: number): number => Math.max(0.01, Math.min(NICHE.depth, thickness - NICHE.clearance))

/** The preset's prism on the clicked face of a wall, its place along the wall snapped; null when the wall is not in the house. */
export function wallPresetShape(doc: HouseDoc, hit: WallHit, id: Id, preset: ShapePreset): FreeShape | null {
  const wall = Object.hasOwn(doc.walls, hit.wallId) ? doc.walls[hit.wallId] : undefined
  if (!wall) return null
  const niche = preset === 'niche'
  const width = niche ? NICHE.width : SHELF.width
  const height = niche ? NICHE.height : SHELF.thickness
  const outline: Vec2[] = [
    { x: -width / 2, z: 0 },
    { x: width / 2, z: 0 },
    { x: width / 2, z: height },
    { x: -width / 2, z: height },
  ]
  const length = arcLength(wall)
  // v50: its width is metres of the wall's face, its place metres of the wall's line.
  const half = width / 2 / faceScale(wall, hit.side)
  const offset = length <= 2 * half ? length / 2 : Math.min(length - half, Math.max(half, snapTo(hit.along, shapeStep())))
  return followWall(doc, {
    ...newShape(id, wall.levelId, 'prism', PRESET_MODES[preset], { x: 0, z: 0 }),
    lift: niche ? NICHE.sill : SHELF.height,
    size: { x: width, y: height, z: niche ? nicheDepth(wallThickness(wall)) : SHELF.depth },
    outline,
    attach: { wallId: wall.id, offset, side: hit.side },
  })
}

/** A click of a preset on a wall face: the shape placed, one "Add shape" commit, then selected. */
export function placeWallPreset(hit: WallHit, preset: ShapePreset): boolean {
  const id = crypto.randomUUID()
  const shape = wallPresetShape(useHouse.getState().doc, hit, id, preset)
  if (!shape) return false
  useHouse.getState().commit('Add shape', (draft) => {
    draft.shapes[id] = shape
  })
  useUI.getState().setSelection({ kind: 'shape', id })
  return true
}
