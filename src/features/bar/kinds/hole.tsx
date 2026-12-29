// v55 (SPEC v55 rules 36 to 45): an opening in a floor in the bar and the strip, whose pictures are the railing round it.
import { railingPart, railingRailPart } from '../../../core/finishEdit'
import { levelBase } from '../../../core/levels'
import { STYLE_COLOURS, styledVoid } from '../../../core/stairStyles'
import { floorOutline } from '../../floors/floorOutline'
import { isStyle } from '../../railings/railingLook'
import { StyledVoidRailing } from '../../stairStyles/StyledStair'
import { Railing } from '../../voids/RailingMeshes'
import { setVoidLook, voidLookOf, type VoidLook } from '../../voids/voidEdits'
import { VOID_PICTURES } from '../pictures'
import { railingColours } from './railing'
import type { KindFile } from './record'

export const hole: KindFile = {
  thing: {
    kind: 'void',
    nouns: () => ({ one: 'opening', many: 'openings' }),
    pictures: {
      all: () => VOID_PICTURES,
      of: (doc, id) => (Object.hasOwn(doc.voids, id) ? voidLookOf(doc.voids[id]) : null),
      pick: (ids, look) => setVoidLook(ids, look as VoidLook),
      ahead: {
        looks: [...Object.keys(STYLE_COLOURS), 'plain'],
        draw(doc, id, look) {
          const own = doc.voids[id]
          if (!own) return null
          if (!isStyle(look)) return <Railing shape={styledVoid(own, undefined)} pickable={false} />
          return <StyledVoidRailing shape={styledVoid(own, look)} style={look} pickable={false} />
        },
      },
    },
    colours(doc, id) {
      const own = Object.hasOwn(doc.voids, id) ? doc.voids[id] : undefined
      return own?.railing ? railingColours(own.railingStyle !== undefined, railingPart(id), railingRailPart(id)) : []
    },
    edit: { name: 'Points', title: 'Move its points and bend its edges' },
    // It is no mesh, and one without a railing draws nothing.
    outline(doc, id) {
      const own = Object.hasOwn(doc.voids, id) ? doc.voids[id] : undefined
      return own ? floorOutline(own).map(({ x, z }) => ({ x, y: levelBase(doc, own.levelId), z })) : []
    },
  },
}
