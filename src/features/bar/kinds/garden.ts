// v57 (SPEC v57 rules 8, 10 and 13): Garden in the hand: its grounds, fences, plants and streets in one strip, each laid by a tool of its own.
import { DRAFT_BUTTONS, TURN_BUTTON } from '../../../hud/draftKeys'
import { useFloorDraft } from '../../floors/floorDraft'
import { useRailingDraft } from '../../railings/railingDraft'
import { GardenAhead } from '../../site/GardenAhead'
import { armGarden, gardenLook, gardenTool, readyGarden, streetInHand, useGarden } from '../../site/gardenHand'
import { useTakesAway } from '../../site/streetHand'
import { WiresAhead } from '../../street/WiresAhead'
import { GARDEN_PICTURES, type GardenLook } from '../partPictures'
import type { KindFile } from './record'

const HOW: Record<string, string> = {
  ground: 'Click corner after corner on the ground; the first one again closes it, as Done does.',
  fence: 'Click an edge for all of it, drag one straight piece, or click point after point; Done finishes.',
  plant: 'Click where it is to grow; R turns it.',
  street: 'Click a side of the lot, two at the most. A click on one that has this street takes it away.',
}
const TAKES_AWAY = 'A click takes this street away.'

const NO_BUTTONS = [] as const
const TURN = [TURN_BUTTON] as const

function useHow(): string {
  const look = useGarden((s) => s.look)
  const takesAway = useTakesAway(streetInHand())
  return takesAway ? TAKES_AWAY : HOW[look.split(':')[0]]
}

function useKeys() {
  const plant = useGarden((s) => s.look.startsWith('plant:'))
  const drawing = useFloorDraft((s) => s.drawing)
  const fencing = useRailingDraft((s) => s.points.length > 0)
  if (drawing || fencing) return DRAFT_BUTTONS
  return plant ? TURN : NO_BUTTONS
}

export const garden: KindFile = {
  parts: [
    {
      id: 'garden',
      places: ['floor', 'railing', 'furniture'],
      tools: ['floor', 'railing', 'furniture'],
      ready: readyGarden,
      tool: gardenTool,
      holds: () => gardenLook() !== null,
      First: GardenAhead,
      ahead: [WiresAhead],
      strip: {
        noun: 'garden',
        how: HOW.ground,
        useHow,
        pictures: GARDEN_PICTURES,
        useLook: () => useGarden((s) => s.look),
        pick: (look) => armGarden(look as GardenLook),
      },
      useKeys,
      begun: () => useFloorDraft.getState().drawing || useRailingDraft.getState().points.length > 0,
    },
  ],
}
