// v57 (SPEC v57 rules 9, 17 and 19): a roof in the bar and More.
import { useMemo } from 'react'
import { roofEndsPart, roofSlopesPart } from '../../../core/finishEdit'
import type { RoofStyle } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { DRAFT_BUTTONS, TURN_BUTTON } from '../../../hud/draftKeys'
import { isRectangle } from '../../roofs/geometry'
import { useRoofDraft } from '../../roofs/roofDraft'
import { pickRoof } from '../../roofs/roofHand'
import { ROOF_REACHES, type RoofReach } from '../../roofs/roofReach'
import { CANOPY_STYLE, roofFollower, roofStyle, setRoofStyle, styleNever } from '../../roofs/roofSettings'
import { RoofAhead } from '../../roofs/RoofAhead'
import { ROOFS_AHEAD } from '../../roofs/RoofsAhead'
import { useBar } from '../barState'
import { ROOF_PICTURES } from '../partPictures'
import { RoofMore } from '../RoofMore'
import { POINTS_FOLLOW } from './floor'
import type { Colour, KindFile } from './record'
import { refusals } from './refusals'

/** Those whose slopes go all round, and leave no end to colour. */
const NO_ENDS: readonly RoofStyle[] = ['cone', 'hip', 'mansard']

const HOW: Record<RoofReach, string> = {
  house: 'Click the house for a roof over all its rooms. Beside it a click sets a corner, and a drag is a rectangle.',
  room: 'Click a room for a roof over that room alone. Beside the house a click sets a corner.',
  corners: 'Click corner after corner, or drag a rectangle.',
}

/** What the points that are set already, or By corners, leave no roof of. */
function useRefused() {
  const nodes = useRoofDraft((s) => s.nodes)
  const byCorners = useBar((s) => s.part === 'roof' && s.choice === 'corners')
  return useMemo(() => {
    const boxed = nodes.length < 4 || (nodes.length === 4 && isRectangle(nodes))
    return refusals(ROOF_PICTURES, (style) =>
      style === 'cone' ? (byCorners || nodes.length > 0 ? 'A cone needs a round room' : null) : !boxed && RECTANGLES.includes(style) ? 'A gable, a shed and a butterfly need 4 points in a rectangle' : null,
    )
  }, [nodes, byCorners])
}
const RECTANGLES: readonly RoofStyle[] = ['gable', 'shed', 'butterfly']

/** Those whose ridge R turns. */
const TURNS: readonly RoofStyle[] = ['gable', 'butterfly']
const NO_BUTTONS = [] as const
const TURN = [TURN_BUTTON]
const DRAWING = [...DRAFT_BUTTONS, TURN_BUTTON]
function useKeys() {
  const turns = useUI((s) => TURNS.includes(s.roofStyle))
  const drawing = useRoofDraft((s) => s.nodes.length > 0)
  return drawing ? (turns ? DRAWING : DRAFT_BUTTONS) : turns ? TURN : NO_BUTTONS
}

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
  parts: [
    {
      id: 'roof',
      places: ['roof'],
      First: RoofAhead,
      ahead: ROOFS_AHEAD,
      strip: {
        noun: 'roof',
        how: HOW.house,
        useHow: () => HOW[(useBar((s) => s.choice) as RoofReach | null) ?? 'corners'],
        pictures: ROOF_PICTURES,
        useLook: () => useUI((s) => s.roofStyle),
        useRefused,
        pick: (look) => pickRoof(look as RoofStyle),
        choices: ROOF_REACHES,
      },
      useKeys,
      begun: () => useRoofDraft.getState().nodes.length > 0,
    },
  ],
}
