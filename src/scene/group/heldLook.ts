// v57 (SPEC v57 rule 8): what a group wears while it waits to be placed: its own finishes, seen through a little, or red.
import { MeshBasicMaterial, type Material } from 'three'
import { COLOR_INVALID, INVALID_OPACITY } from '../../core/constants'
import type { FloorFinish, TrimFinish, WallFinish } from '../../core/types'
import type { FinishFamily } from '../../core/finishes'
import { surfaceMaterial } from '../../features/finishes/materials'
import { floorMaterial, isGlassFloor } from '../../features/floors/materials'

/** Seen through a little: what lies flat or stands by itself, and what is a body of many faces, which is seen through as one. */
export const WAITS = { opacity: 0.7 }
export const WAITS_WHOLE = { ...WAITS, inDepth: true }
/** As deep a red over a bright sky as over the grass, now that only the front of it is coloured (HeldStill). */
const refused = { ...WAITS, tint: COLOR_INVALID }
/** What lies flat where it cannot be: the red has no pattern, as a floor's is seen from close by. */
export const REFUSED_FLAT = { ...refused, plain: true }

/** What waits is drawn over the floor that waits under it, and over the house. */
export const HELD_ORDER = 2

/** A plant's colours are in its leaves (plantGeometry), so its red is a material of its own. */
export const REFUSED_PLANT = new MeshBasicMaterial({ color: COLOR_INVALID, transparent: true, opacity: INVALID_OPACITY, depthWrite: false })

/** Each material seen through a little and the red one in its place, and the way back. */
const reds = new WeakMap<Material, Material>()
const owns = new WeakMap<Material, Material>()
function paired(family: FinishFamily, finish: WallFinish | TrimFinish, invalid: boolean, inDepth = false): Material {
  const own = surfaceMaterial(family, finish, { ...WAITS, inDepth })
  let red = reds.get(own)
  if (!red) {
    red = surfaceMaterial(family, finish, { ...refused, inDepth })
    reds.set(own, red)
    owns.set(red, own)
  }
  return invalid ? red : own
}
/** What a mesh of these wears in the other look: it turns red without being built or drawn up again (HeldStill). */
export const inLook = (material: Material, invalid: boolean): Material => (invalid ? reds : owns).get(material) ?? material

/** Kept as they are, for a wall's body is drawn up anew when they change. */
export const heldWall = {
  seen: (finish: WallFinish) => paired('wall', finish, false, true),
  refused: (finish: WallFinish) => paired('wall', finish, true, true),
}
export const trimLook = (finish: TrimFinish, invalid: boolean) => paired('trim', finish, invalid)
/** Glass has a look of its own, which is seen through already. */
export const heldFloor = (finish: FloorFinish, invalid: boolean) =>
  invalid ? surfaceMaterial('floor', finish, REFUSED_FLAT) : isGlassFloor(finish) ? floorMaterial(finish) : surfaceMaterial('floor', finish, WAITS)
/** A free shape wears a wall's finish. */
export const heldShape = (finish: WallFinish, invalid: boolean) => (invalid ? heldWall.refused : heldWall.seen)(finish)
