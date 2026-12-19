// v42 (SPEC v42 P1, P3): the brush's and the wall card's part for a wall's ends or its top. Unpainted, it wears the
// outside face's finish (side A on a lone wall or a partition), which the card and a pick-up show whole.
import { wallSkinPart, type FinishPart, type WallSkinPart } from '../../core/finishEdit'
import type { Id } from '../../core/types'
import { houseView } from '../../core/view'
import { skinSide } from './thickness'

/** The side is read on the house as shown (repeat copies make rooms too), as the walls are drawn. */
export const wallSkinOf = (id: Id, which: WallSkinPart): FinishPart =>
  wallSkinPart(id, which, (doc, wall) => wall.finish[skinSide(houseView(doc), wall)])
