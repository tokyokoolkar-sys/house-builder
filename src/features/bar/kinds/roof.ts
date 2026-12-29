// v57 (SPEC v57 rules 9, 17 and 19): a roof in the bar and More.
import { roofEndsPart, roofSlopesPart } from '../../../core/finishEdit'
import type { RoofStyle } from '../../../core/types'
import { CANOPY_STYLE, roofFollower, roofStyle, setRoofStyle, styleNever } from '../../roofs/roofSettings'
import { ROOF_PICTURES } from '../partPictures'
import { RoofMore } from '../RoofMore'
import { POINTS_FOLLOW } from './floor'
import type { Colour, KindFile } from './record'
import { refusals } from './refusals'

/** Those whose slopes go all round, and leave no end to colour. */
const NO_ENDS: readonly RoofStyle[] = ['cone', 'hip', 'mansard']

export const roof: KindFile = {
  thing: {
    kind: 'roof',
    nouns: () => ({ one: 'roof', many: 'roofs' }),
    pictures: {
      all: () => ROOF_PICTURES,
      of: (doc, id) => (Object.hasOwn(doc.roofs, id) ? roofStyle(doc, doc.roofs[id]) : null),
      pick: (ids, look) => setRoofStyle(ids, look as RoofStyle),
      bound: (doc, id) => (Object.hasOwn(doc.roofs, id) && roofFollower(doc, doc.roofs[id])?.pair === 'wall-roof' ? CANOPY_STYLE : null),
      refused: (doc, id) => (Object.hasOwn(doc.roofs, id) ? refusals(ROOF_PICTURES, (style) => styleNever(doc.roofs[id], style)) : null),
    },
    colours(doc, id): Colour[] {
      const own = Object.hasOwn(doc.roofs, id) ? doc.roofs[id] : undefined
      if (!own) return []
      const slopes: Colour = { menu: 'slopes', label: 'Slopes', part: roofSlopesPart(id, own.style) }
      return NO_ENDS.includes(own.style) ? [slopes] : [slopes, { menu: 'ends', label: 'Ends', part: roofEndsPart(id) }]
    },
    edit: { name: 'Points', title: 'Move its points and bend its edges', never: (doc, id) => (doc.roofs[id]?.follower === undefined ? null : POINTS_FOLLOW) },
    More: RoofMore,
  },
}
