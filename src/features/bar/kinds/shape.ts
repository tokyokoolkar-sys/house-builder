// v57 (SPEC v57 rules 17 and 19): a shape in the bar and More. It has no small picture: another shape is another thing (rule 10).
import { shapePart } from '../../../core/finishEdit'
import type { HouseDoc, Id } from '../../../core/types'
import { leans } from '../../shapes/rings'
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
}
