// One material per floor finish, shared by every floor of that kind and colour, plus the translucent previews.
import { MeshBasicMaterial } from 'three'
import { COLOR_INVALID, COLOR_POP, INVALID_OPACITY } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { FloorFinish, WallFinish } from '../../core/types'
import { surfaceMaterial } from '../finishes/materials'

/** The kind's pattern tinted by the finish's colour. */
export const floorMaterial = (finish: FloorFinish) => surfaceMaterial('floor', finish)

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

/** Translucent fill for a shape being drawn or dragged; red when it could not close. */
export const previewMaterial = (invalid: boolean): MeshBasicMaterial => (invalid ? previews.invalid : previews.valid)
