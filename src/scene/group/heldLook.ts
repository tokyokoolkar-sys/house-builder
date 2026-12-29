// v57 (SPEC v57 rule 8): what a group wears while it waits to be placed: its own finishes, seen through a little, or red.
import { MeshBasicMaterial } from 'three'
import { COLOR_INVALID, INVALID_OPACITY } from '../../core/constants'
import type { TrimFinish, WallFinish } from '../../core/types'
import { surfaceMaterial } from '../../features/finishes/materials'

const seen = { opacity: 0.7 }
const refused = { opacity: INVALID_OPACITY, tint: COLOR_INVALID }

/** A plant's colours are in its leaves (plantGeometry), so its red is a material of its own. */
export const REFUSED_PLANT = new MeshBasicMaterial({ color: COLOR_INVALID, transparent: true, opacity: INVALID_OPACITY, depthWrite: false })

/** Kept as they are, for a wall's body is built anew when they change. */
export const heldWall = {
  seen: (finish: WallFinish) => surfaceMaterial('wall', finish, { ...seen, inDepth: true }),
  refused: (finish: WallFinish) => surfaceMaterial('wall', finish, { ...refused, inDepth: true }),
}
export const trimLook = (finish: TrimFinish, invalid: boolean) => surfaceMaterial('trim', finish, invalid ? refused : seen)
/** A free shape wears a wall's finish. */
export const heldShape = (finish: WallFinish, invalid: boolean) => (invalid ? heldWall.refused : heldWall.seen)(finish)
