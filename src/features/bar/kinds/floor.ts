// v57 (SPEC v57 rules 9, 14, 17 and 19): a drawn floor in the bar and More.
import { floorSidesPart, floorTopPart } from '../../../core/finishEdit'
import type { FloorFinishKind } from '../../../core/types'
import { followerOfSelection } from '../../follow/group'
import { FloorAhead } from '../../floors/FloorAhead'
import { setFloorFinish } from '../../floors/floorEdit'
import { SELECTED_FLOOR_KINDS } from '../../floors/selectedFloorKinds'
import { FloorMore } from '../FloorMore'
import { floorLookOf, pickFloor } from '../../floors/floorSettings'
import { FLOOR_REACHES, type FloorReach } from '../../floors/floorReach'
import { useFloorDraft } from '../../floors/floorDraft'
import { gardenLook } from '../../site/gardenHand'
import { GROUND_REFUSAL } from '../../voids/voidEdits'
import { DRAFT_BUTTONS } from '../../../hud/draftKeys'
import { GROUND_LEVEL_ID } from '../../../core/constants'
import { useUI } from '../../../core/ui'
import { useBar } from '../barState'
import { FLOOR_FINISH_PICTURES, FLOOR_PICTURES, type FloorLook } from '../partPictures'
import type { Colour, KindFile } from './record'

/** Why one that follows another part has no points. */
export const POINTS_FOLLOW = 'Its outline follows another part: Unlink it in More to move its points'

const NO_BUTTONS = [] as const
const OPENINGS = ['opening:round', 'opening:corners'] as const satisfies readonly FloorLook[]
const isOpening = (look: string) => OPENINGS.some((one) => one === look)

const HOW: Record<FloorReach, string> = {
  room: 'Click a room for its floor. Beside the house a click sets a corner, and a drag is a rectangle.',
  storey: 'Click a room and every room of this storey gets it. Beside the house a click sets a corner.',
  corners: 'Click corner after corner, or drag a rectangle.',
}
const HOW_OPENING: Partial<Record<FloorLook, string>> = {
  'opening:round': 'Click its middle, then a point on its edge.',
  'opening:corners': HOW.corners,
}

function useHow(): string {
  const look = useUI(floorLookOf)
  const reach = useBar((s) => s.choice) as FloorReach | null
  return (look && HOW_OPENING[look]) ?? HOW[reach ?? 'corners']
}

const useRefused = () => (useUI((s) => s.activeLevelId === GROUND_LEVEL_ID) ? { looks: OPENINGS, says: GROUND_REFUSAL } : null)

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
  parts: [
    {
      id: 'floor',
      // An opening too is one of its pictures.
      places: ['floor', 'void'],
      // A ground on the same tool is Garden's.
      holds: () => gardenLook() === null,
      First: FloorAhead,
      strip: {
        noun: 'floor',
        how: HOW.room,
        useHow,
        pictures: FLOOR_PICTURES,
        useLook: () => useUI(floorLookOf),
        useRefused,
        pick: (look) => pickFloor(look as FloorLook),
        choices: FLOOR_REACHES,
        chosenFor: (look) => !isOpening(look),
      },
      useKeys: () => (useFloorDraft((s) => s.drawing) ? DRAFT_BUTTONS : NO_BUTTONS),
      begun: () => useFloorDraft.getState().drawing,
    },
  ],
}
