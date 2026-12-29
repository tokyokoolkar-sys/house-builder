// v57 (SPEC v57 rules 6 and 38): Room has one picture and so no strip, only a line while the lot is empty.
import { isLotEmpty } from '../../../core/bulldoze'
import { useLastPointer } from '../../../core/pointer'
import { useHouse } from '../../../core/store'
import { TURN_BUTTON } from '../../../hud/draftKeys'
import type { KindFile } from './record'

const NO_BUTTONS = [] as const
const TURN = [TURN_BUTTON] as const

export const room: KindFile = {
  parts: [
    {
      id: 'room',
      places: ['wall', 'room'],
      useLine: () => (useHouse((s) => isLotEmpty(s.doc)) ? 'Drag on the grass to make your first room' : null),
      useKeys: () => (useLastPointer((s) => s.kind === 'touch') ? TURN : NO_BUTTONS),
    },
  ],
}
