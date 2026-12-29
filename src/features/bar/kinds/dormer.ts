// v57 (SPEC v57 rules 18 and 22): a dormer in the bar. It is held on its roof and never selected; Delete takes it and leaves the roof.
import { levelTop } from '../../../core/levels'
import type { HouseDoc, Id } from '../../../core/types'
import { deleteDormer } from '../../roofs/dormerEdit'
import { dormerPoint, fittedDormers } from '../../roofs/dormers'
import { heldDormer, letGoDormer, useHeldDormer } from '../../roofs/heldDormer'
import { roofFacesOf } from '../../roofs/roofEdges'
import { drawnRoof } from '../../roofs/smoothPoints'
import type { KindFile } from './record'

/** Two roofs may have a dormer of the same name, one being a copy of the other. */
const nameOf = (roofId: Id, dormerId: Id): Id => `${roofId}/${dormerId}`

/** The corners of its front, and the two ends of its ridge. */
function corners(doc: HouseDoc, id: Id) {
  const held = heldDormer()
  if (!held || nameOf(held.roof.id, held.dormer.id) !== id) return []
  const shown = drawnRoof(held.roof)
  const fitted = fittedDormers(shown, levelTop(doc, shown.levelId), roofFacesOf(doc, shown)).find(({ dormer }) => dormer.id === held.dormer.id)
  if (!fitted) return []
  const { dormer, shape } = fitted
  const at = (y: number, back: number, along: number) => ({ y, ...dormerPoint(dormer, shape, back, along) })
  const front = [-dormer.width / 2, dormer.width / 2].flatMap((along) => [at(shape.foot, 0, along), at(shape.eave, 0, along)])
  return shape.ridge ? [...front, at(shape.ridge.height, 0, 0), at(shape.ridge.height, shape.ridge.back, 0)] : front
}

export const dormer: KindFile = {
  thing: {
    kind: 'dormer',
    nouns: () => ({ one: 'dormer', many: 'dormers' }),
    held: {
      now() {
        const held = heldDormer()
        return held && nameOf(held.roof.id, held.dormer.id)
      },
      subscribe: (heard) => useHeldDormer.subscribe(heard),
      letGo: letGoDormer,
      remove() {
        const held = heldDormer()
        if (held) deleteDormer(held.roof, held.dormer.id)
      },
    },
    outline: corners,
  },
}
