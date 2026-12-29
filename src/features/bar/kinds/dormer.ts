// v57 (SPEC v57 rules 18 and 22): a dormer in the bar. It is held on its roof and never selected; Delete takes it and leaves the roof.
import { levelTop } from '../../../core/levels'
import type { Dormer, HouseDoc, Id } from '../../../core/types'
import { deleteDormer, restyledDormer, restyleDormer } from '../../roofs/dormerEdit'
import { DORMER_MISFIT, dormerPoint, fittedDormers } from '../../roofs/dormers'
import { heldDormer, letGoDormer, useHeldDormer } from '../../roofs/heldDormer'
import { roofFacesOf } from '../../roofs/roofEdges'
import { drawnRoof } from '../../roofs/smoothPoints'
import { DormerMore } from '../DormerMore'
import { DORMER_PICTURES } from '../partPictures'
import type { KindFile } from './record'
import { refusals } from './refusals'

/** Two roofs may have a dormer of the same name, one being a copy of the other. */
const nameOf = (roofId: Id, dormerId: Id): Id => `${roofId}/${dormerId}`

/** The one of that name, held as it must be to have a bar. */
function dormerOf(id: Id) {
  const held = heldDormer()
  return held && nameOf(held.roof.id, held.dormer.id) === id ? held : null
}

/** The corners of its front, and the two ends of its ridge. */
function corners(doc: HouseDoc, id: Id) {
  const held = dormerOf(id)
  if (!held) return []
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
    pictures: {
      all: () => DORMER_PICTURES,
      of: (_doc, id) => dormerOf(id)?.dormer.style ?? null,
      pick([id], look) {
        const held = dormerOf(id)
        if (held) restyleDormer(held.roof, held.dormer, look as Dormer['style'])
      },
      refused(_doc, id) {
        const held = dormerOf(id)
        return held && refusals(DORMER_PICTURES, (style) => (style === held.dormer.style || restyledDormer(held.roof, held.dormer, style) ? null : DORMER_MISFIT))
      },
    },
    More: DormerMore,
    outline: corners,
  },
}
