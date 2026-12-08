// What the card row's buttons do (SPEC v9 Q8), apart from the buttons, so they can be run on their own.
import { duplicate } from '../core/clipboard'
import { turnSelection } from '../core/groupActions'
import { useHouse } from '../core/store'

export interface CardAction {
  /** what the button shows */
  label: string
  /** its name for screen readers, when the label is a symbol */
  name?: string
  /** the key that does the same */
  key: string
  /** a turn, which needs something that can turn */
  turns: boolean
  run: () => void
}

/** In the row's order. Rotate left is counter-clockwise seen from above. Duplicate is Ctrl+D's: a ghost to place. */
export const CARD_ACTIONS: readonly CardAction[] = [
  { label: '↺', name: 'Rotate left', key: 'Shift+R', turns: true, run: () => void turnSelection('left') },
  { label: '↻', name: 'Rotate right', key: 'R', turns: true, run: () => void turnSelection('right') },
  { label: 'Duplicate', key: 'Ctrl+D', turns: false, run: duplicate },
  { label: 'Delete', key: 'Del', turns: false, run: () => useHouse.getState().deleteSelection() },
]
