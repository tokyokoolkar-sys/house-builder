// One material per wall finish, shared by every wall, plus its selected variant.
import { COLOR_POP } from '../../core/constants'
import type { WallFinish } from '../../core/types'
import { surfaceMaterial } from '../finishes/materials'

/** The finish's pattern tinted by its colour. Platform sides, slab edges and ceilings use it too. */
export const wallMaterial = (finish: WallFinish, selected: boolean) =>
  surfaceMaterial('wall', finish, { glow: selected ? COLOR_POP : undefined })
