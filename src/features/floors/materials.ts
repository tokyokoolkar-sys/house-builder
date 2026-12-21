// One material per floor finish, shared by every floor of that kind and colour, plus the translucent previews.
import { MeshBasicMaterial, MeshStandardMaterial } from 'three'
import { COLOR_INVALID, COLOR_POP, INVALID_OPACITY } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { FloorFinish, WallFinish } from '../../core/types'
import { surfaceMaterial } from '../finishes/materials'

/** v24 (SPEC v24 F1): a drawn floor finished in glass. Clear and walkable, so its finish is never a pattern. */
export const isGlassFloor = (finish: FloorFinish): boolean => finish.kind === 'glass'

/** One material for every glass floor, in both looks: pale blue-green, see-through (SPEC v24 rule 1). */
const glassFloor = new MeshStandardMaterial({
  color: '#cfe6e2',
  transparent: true,
  opacity: 0.3,
  roughness: 0.05,
  metalness: 0,
  depthWrite: false,
})

/** A glass floor is drawn after the opaque things, as the water is (SPEC v24 rule 2). */
export const GLASS_RENDER_ORDER = 1

/** The kind's pattern tinted by the finish's colour; a glass floor is the glass material instead. */
export const floorMaterial = (finish: FloorFinish): MeshStandardMaterial =>
  isGlassFloor(finish) ? glassFloor : surfaceMaterial('floor', finish)

/** A slab's edge: the chalk of an unpainted wall, unless a room's ceiling finish paints it. */
export const slabEdgeMaterial = surfaceMaterial('wall', DEFAULT_FINISH.wall())

/** The edge and underside of a slab in this finish. */
export const slabEdgeFor = (finish: WallFinish) => surfaceMaterial('wall', finish)

const PREVIEW_OPACITY = 0.28

const previews = {
  valid: new MeshBasicMaterial({
    color: COLOR_POP,
    transparent: true,
    opacity: PREVIEW_OPACITY,
    depthWrite: false,
  }),
  invalid: new MeshBasicMaterial({
    color: COLOR_INVALID,
    transparent: true,
    opacity: INVALID_OPACITY,
    depthWrite: false,
  }),
}

/** v49 (round 2 Q3): the rooms of the level below under the floor tool's Room mode, fainter than a preview. */
export const faintMaterial = new MeshBasicMaterial({ color: COLOR_POP, transparent: true, opacity: PREVIEW_OPACITY / 3, depthWrite: false })

/** Translucent fill for a shape being drawn or dragged; red when it could not close. */
export const previewMaterial = (invalid: boolean): MeshBasicMaterial => (invalid ? previews.invalid : previews.valid)
