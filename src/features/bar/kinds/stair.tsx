// v55 (SPEC v55 rules 36 to 45): a stair in the bar, the strip and More.
import { stairFramePart, stairPart } from '../../../core/finishEdit'
import { currentLevel, stairRise } from '../../../core/levels'
import { STYLE_COLOURS, styledStair } from '../../../core/stairStyles'
import type { StairStyle } from '../../../core/types'
import { TURN_BUTTON } from '../../../hud/draftKeys'
import { isStyle } from '../../railings/railingLook'
import { otherShapeProblem, setStairLook, shapedFor } from '../../stairs/stairEdit'
import { stairProblem } from '../../stairs/stairRules'
import { useStairSettings } from '../../stairs/stairSettings'
import { StairAhead } from '../../stairs/StairAhead'
import { stairStyleOf } from '../../stairStyles/layout'
import { StyledStairParts } from '../../stairStyles/StyledStair'
import { Handrail } from '../Handrail'
import { STAIR_PICTURES, stairLookOf, type StairLook } from '../pictures'
import { StairMore } from '../StairMore'
import type { KindFile } from './record'

export const stair: KindFile = {
  thing: {
    kind: 'stair',
    nouns: () => ({ one: 'stair', many: 'stairs' }),
    pictures: {
      all: () => STAIR_PICTURES,
      of: (doc, id) => (Object.hasOwn(doc.stairs, id) ? stairLookOf(doc.stairs[id]) : null),
      pick: (ids, look) => setStairLook(ids, look as StairLook),
      // SPEC v55 rule 41: those of the other shape. On a spiral that is all the others: they are one shape, its flights.
      refused(doc, id) {
        const own = Object.hasOwn(doc.stairs, id) ? doc.stairs[id] : undefined
        const reason = own ? otherShapeProblem(doc, own) : null
        if (!own || !reason) return null
        const spiral = own.kind === 'spiral'
        return { looks: STAIR_PICTURES.map(({ look }) => look).filter((look) => (look === 'spiral') !== spiral), says: `${spiral ? 'With flights' : 'As a spiral'}: ${reason}` }
      },
      ahead: {
        looks: Object.keys(STYLE_COLOURS),
        draw(doc, id, look) {
          const own = doc.stairs[id]
          return own && own.kind !== 'spiral' && isStyle(look) ? <StyledStairParts stair={{ ...styledStair(own, look), style: look }} height={stairRise(doc, own)} look="solid" pickable={false} /> : null
        },
      },
    },
    colours(doc, id) {
      const own = Object.hasOwn(doc.stairs, id) ? doc.stairs[id] : undefined
      if (!own) return []
      if (!stairStyleOf(own)) return [{ menu: 'wood', label: 'Stair', part: stairPart(id) }]
      return [
        { menu: 'wood', label: 'Steps and handrail', part: stairPart(id) },
        { menu: 'frame', label: 'Frame', part: stairFramePart(id) },
      ]
    },
    Also: Handrail,
    menus: ['handrail'],
    // SPEC v55 rules 34 and 37: why it is red: what was put or changed round it since can leave it nowhere to stand.
    problem: (doc, id) => (Object.hasOwn(doc.stairs, id) ? stairProblem(doc, doc.stairs[id]) : null),
    More: StairMore,
  },
  parts: [
    {
      id: 'stair',
      places: ['stair'],
      First: ({ look }) => (look === null ? null : <StairAhead look={look as StairLook} />),
      ahead: STAIR_PICTURES.map(({ look }) => () => <StairAhead look={look} />),
      strip: {
        noun: 'stair',
        how: 'Press where it starts and drag the way it climbs; Shift places more than one.',
        pictures: STAIR_PICTURES,
        useLook: () => useStairSettings(stairLookOf),
        pick(look) {
          const style = look === 'plain' || look === 'spiral' ? undefined : (look as StairStyle)
          useStairSettings.setState({ ...shapedFor(useStairSettings.getState(), look as StairLook, currentLevel().climb), style }, true)
        },
      },
      useKeys: () => [TURN_BUTTON],
    },
  ],
}
