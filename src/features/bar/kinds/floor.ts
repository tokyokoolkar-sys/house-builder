// v57 (SPEC v57 rules 9, 14, 17 and 19): a drawn floor in the bar and More.
import { floorSidesPart, floorTopPart } from '../../../core/finishEdit'
import type { FloorFinishKind } from '../../../core/types'
import { followerOfSelection } from '../../follow/group'
import { setFloorFinish } from '../../floors/floorEdit'
import { SELECTED_FLOOR_KINDS } from '../../floors/selectedFloorKinds'
import { FloorMore } from '../FloorMore'
import { FLOOR_FINISH_PICTURES } from '../partPictures'
import type { Colour, KindFile } from './record'

/** Why one that follows another part has no points. */
export const POINTS_FOLLOW = 'Its outline follows another part: Unlink it in More to move its points'

export const floor: KindFile = {
  thing: {
    kind: 'floor',
    nouns: () => ({ one: 'floor', many: 'floors' }),
    pictures: {
      all: () => FLOOR_FINISH_PICTURES,
      of: (doc, id) => (Object.hasOwn(doc.floors, id) ? doc.floors[id].finish.kind : null),
      pick: (ids, look) => setFloorFinish(ids, look as FloorFinishKind),
    },
    // A platform has a top and sides, and so has a sunken floor (v13), the walls of its pit; a flat one is all top.
    colours(doc, id): Colour[] {
      const own = Object.hasOwn(doc.floors, id) ? doc.floors[id] : undefined
      if (!own) return []
      const flat = own.height === 0
      const top: Colour = { menu: 'top', label: flat ? 'Floor' : 'Top', part: floorTopPart(id, SELECTED_FLOOR_KINDS) }
      return flat ? [top] : [top, { menu: 'sides', label: 'Sides', part: floorSidesPart(id) }]
    },
    edit: { name: 'Points', title: 'Move its points and bend its edges', never: (doc, id) => (followerOfSelection(doc, { kind: 'floor', id }) ? POINTS_FOLLOW : null) },
    More: FloorMore,
  },
}
