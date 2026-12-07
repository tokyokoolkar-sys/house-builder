// One material per wall finish, shared by every wall.
import type { WallFinish } from '../../core/types'
import { surfaceMaterial } from '../finishes/materials'

/** The finish's pattern tinted by its colour. Platform sides, slab edges and ceilings use it too. */
export const wallMaterial = (finish: WallFinish) => surfaceMaterial('wall', finish)
