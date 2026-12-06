// One material per floor kind, shared by every floor of that kind, plus the translucent previews.
import { MeshBasicMaterial, MeshStandardMaterial } from 'three'
import { COLOR_INVALID, COLOR_POP, INVALID_OPACITY, PALETTE_HEX } from '../../core/constants'
import type { FloorFinish, FloorFinishKind } from '../../core/types'
import { floorTexture } from './textures'

const cache = new Map<FloorFinishKind, MeshStandardMaterial>()

/** Drawn from the kind's texture alone until the v6 tinting lands (every v5 floor has its kind's own colour). */
export function floorMaterial({ kind }: FloorFinish): MeshStandardMaterial {
  let material = cache.get(kind)
  if (!material) {
    material = new MeshStandardMaterial({
      map: floorTexture(kind),
      roughness: 0.9,
    })
    cache.set(kind, material)
  }
  return material
}

/** A slab's edge and ceiling: the chalk of an unpainted wall. */
export const slabEdgeMaterial = new MeshStandardMaterial({
  color: PALETTE_HEX.chalk,
  roughness: 0.92,
})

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
