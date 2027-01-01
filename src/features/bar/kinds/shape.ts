// v57 (SPEC v57 rules 8, 12, 17 and 19): a free shape in the bar, the strip and More. It has no small picture: another shape is another thing (rule 10).
import { shapePart } from '../../../core/finishEdit'
import type { HouseDoc, Id } from '../../../core/types'
import { DRAFT_BUTTONS } from '../../../hud/draftKeys'
import { useKnife } from '../../shapes/knife/knifeStore'
import { leans } from '../../shapes/rings'
import { pickShape, shapeLookOf } from '../../shapes/shapeHand'
import { CutAhead, ShapeAhead } from '../../shapes/ShapesAhead'
import { useShapeTool } from '../../shapes/shapeToolStore'
import { SHAPE_PICTURES, type ShapeLook } from '../partPictures'
import { ShapeHead } from '../ShapeHead'
import { ShapeMode } from '../ShapeMode'
import { ShapeMore } from '../ShapeMore'
import type { KindFile } from './record'

/** Why there is no ring to lean one over by. */
export const HELD_BY = {
  wall: 'It lies on a wall: Detach it in More to lean it',
  face: 'It lies on a floor or a roof: Detach it in More to lean it',
  upright: 'It was made to stand upright on a slope, and stays so',
} as const

function tiltNever(doc: HouseDoc, id: Id): string | null {
  const own = Object.hasOwn(doc.shapes, id) ? doc.shapes[id] : undefined
  if (!own || leans(own)) return null
  return own.attach ? HELD_BY.wall : own.host ? HELD_BY.face : HELD_BY.upright
}

const ADDS = 'Click where it goes. It snaps to the edges and corners near it; hold Alt and nothing snaps.'
const CUTS = 'Click where it goes: what it overlaps is cut away.'
const THROUGH = 'Click a wall and it goes right through, or click where it goes: what it overlaps is cut away.'
const PULL = 'Then pull the arrow out to add, in to cut.'
const HOW: Partial<Record<ShapeLook, string>> = {
  niche: 'Click a wall for a niche in its face.',
  shelf: 'Click a wall for a shelf on its face.',
  'knife:rectangle': `Click two opposite corners on a wall, a floor or a roof. ${PULL}`,
  'knife:circle': `Click the middle, then the edge, on a wall, a floor or a roof. ${PULL}`,
  'knife:corners': `Click corner after corner on a wall, a floor or a roof. ${PULL}`,
}

function useHow(): string {
  const look = useShapeTool(shapeLookOf)
  const cuts = useShapeTool((s) => s.mode === 'cut')
  const drawn = useKnife((s) => s.outline?.closed === true)
  if (drawn) return 'Pull the arrow out to add, in to cut.'
  return HOW[look] ?? (!cuts ? ADDS : look === 'box' ? THROUGH : CUTS)
}

const NO_BUTTONS = [] as const
/** Done closes an outline drawn by its corners; a second click closes the others, and a closed one waits for its arrow. */
const NO_DONE = DRAFT_BUTTONS.filter(({ key }) => key !== 'Enter')
function useKeys() {
  const closed = useKnife((s) => s.outline?.closed ?? null)
  const byCorners = useShapeTool((s) => s.draw === 'points')
  return closed === null ? NO_BUTTONS : !closed && byCorners ? DRAFT_BUTTONS : NO_DONE
}

export const shape: KindFile = {
  thing: {
    kind: 'shape',
    nouns: () => ({ one: 'shape', many: 'shapes' }),
    Also: ShapeMode,
    // A cut keeps its finish and never shows it (SPEC v10 Q21).
    colours: (doc, id) => (Object.hasOwn(doc.shapes, id) && doc.shapes[id].mode === 'solid' ? [{ menu: 'shape', label: 'Shape', part: shapePart(id) }] : []),
    edit: { name: 'Tilt', title: 'Lean it over by its rings', never: tiltNever },
    More: ShapeMore,
  },
  parts: [
    {
      id: 'shape',
      places: ['shape'],
      First: ShapeAhead,
      ahead: [CutAhead],
      strip: {
        noun: 'shape',
        how: ADDS,
        useHow,
        pictures: SHAPE_PICTURES,
        useLook: () => useShapeTool(shapeLookOf),
        pick: (look) => pickShape(look as ShapeLook),
        Before: ShapeHead,
      },
      useKeys,
      begun: () => useKnife.getState().outline !== null,
    },
  ],
}
