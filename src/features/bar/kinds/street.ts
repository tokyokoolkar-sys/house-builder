// v57 (SPEC v57 rules 9, 19 and 22): a street in the bar. It is held by the side of the lot it was clicked on; its style, its neighbours and its
// wind are those of every side, and Delete takes that side's street away.
import { lotOf } from '../../../core/lot'
import { STREET_STYLES, styleOf } from '../../../core/streetStyle'
import type { HouseDoc, Id, StreetSide } from '../../../core/types'
import { heldStreet, letGoStreet, useHeldStreet } from '../../site/heldStreet'
import { roadAt } from '../../site/street'
import { removeStreet, setStreetStyle } from '../../site/streetEdit'
import { GARDEN_PICTURES } from '../partPictures'
import { ShuffleStreet, StreetMore } from '../StreetMore'
import type { KindFile } from './record'

const PICTURES = GARDEN_PICTURES.filter(({ look }) => look.startsWith('street:')).map(({ look, name, file }) => ({ look: look.slice('street:'.length), name, file }))

/** The corners of it along the lot, for it goes on to the end of the world. */
function corners(doc: HouseDoc, id: Id) {
  const lot = lotOf(doc)
  const { minX, maxX, minZ, maxZ } = roadAt(lot, id as StreetSide)
  const [x, z] = [lot.w / 2, lot.d / 2]
  const across = id === 'top' || id === 'bottom'
  return (across ? [-x, x] : [minX, maxX]).flatMap((px) => (across ? [minZ, maxZ] : [-z, z]).map((pz) => ({ x: px, y: 0, z: pz })))
}

export const street: KindFile = {
  thing: {
    kind: 'street',
    nouns: () => ({ one: 'street', many: 'streets' }),
    pictures: {
      all: () => PICTURES,
      of: ({ site: { context } }) => (context ? styleOf(context) : null),
      pick: (_ids, look) => {
        const style = STREET_STYLES.find((one) => one === look)
        if (style) setStreetStyle(style)
      },
    },
    Also: ShuffleStreet,
    More: StreetMore,
    held: {
      now: heldStreet,
      subscribe: (heard) => useHeldStreet.subscribe(heard),
      letGo: letGoStreet,
      remove() {
        const side = heldStreet()
        if (side) removeStreet(side)
      },
    },
    outline: corners,
  },
}
